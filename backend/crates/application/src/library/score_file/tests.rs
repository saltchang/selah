use std::sync::Mutex;

use domain::shared::{MemberId, Role};
use uuid::Uuid;

use super::*;
use crate::tests::block_on;

const NOW: SystemTime = SystemTime::UNIX_EPOCH;

struct Fixed;

impl Clock for Fixed {
    fn now(&self) -> SystemTime {
        NOW + Duration::from_hours(100)
    }
}

/// Bytes in the chunks given, which records how many chunks were read.
struct Chunks {
    chunks: Vec<Vec<u8>>,
    read: usize,
}

impl Chunks {
    fn of(bytes: &[u8]) -> Self {
        Self {
            chunks: vec![bytes.to_vec()],
            read: 0,
        }
    }
}

impl ByteStream for Chunks {
    fn next_chunk(&mut self) -> PortFuture<'_, Option<Vec<u8>>> {
        let chunk = self.chunks.get(self.read).cloned();
        self.read += 1;
        Box::pin(async move { Ok(chunk) })
    }
}

#[derive(Debug, PartialEq, Eq)]
enum Call {
    Stage(u64),
    Discard(String),
    DiscardStagedBefore(SystemTime),
    Read(ContentHash, Range<u64>),
    Check(ContentHash),
    Attach(VersionId, ScoreType, ScoreFormat, String, AuditEvent),
    Sweep(SystemTime, SystemTime),
}

/// A store and a repository in one, which records every call. Each attach fails with `attach_error`, and each
/// discard of old staged files with `staged_error`, when it is set.
#[derive(Default)]
struct Recorder {
    calls: Mutex<Vec<Call>>,
    attach_error: Option<AppError>,
    staged_error: Option<AppError>,
    broken: Vec<(ContentHash, StoredState)>,
}

impl Recorder {
    fn record(&self, call: Call) {
        self.calls.lock().unwrap().push(call);
    }

    fn calls(&self) -> Vec<Call> {
        std::mem::take(&mut self.calls.lock().unwrap())
    }
}

fn hash(n: u8) -> ContentHash {
    ContentHash([n; 32])
}

fn score_file(version: VersionId, format: ScoreFormat) -> ScoreFile {
    ScoreFile {
        id: ScoreFileId::new(Uuid::from_u128(9)),
        version,
        score_type: ScoreType::Staff,
        format,
        hash: hash(1),
        size: 10,
    }
}

impl ScoreFileStore for Recorder {
    fn stage<'a>(&'a self, bytes: &'a mut dyn ByteStream, limit: u64) -> PortFuture<'a, StagedFile> {
        self.record(Call::Stage(limit));
        Box::pin(async move {
            let first = bytes.next_chunk().await?.unwrap_or_default();
            Ok(StagedFile {
                name: "staged-1".to_owned(),
                hash: hash(1),
                size: 10,
                first_bytes: first.into_iter().take(ScoreFormat::SIGNATURE_BYTES).collect(),
            })
        })
    }

    fn keep<'a>(&'a self, _: &'a StagedFile) -> PortFuture<'a, ()> {
        Box::pin(async { Ok(()) })
    }

    fn discard(&self, staged: StagedFile) -> PortFuture<'_, ()> {
        self.record(Call::Discard(staged.name));
        Box::pin(async { Ok(()) })
    }

    fn discard_staged_before(&self, before: SystemTime) -> PortFuture<'_, ()> {
        self.record(Call::DiscardStagedBefore(before));
        let result = self.staged_error.clone().map_or(Ok(()), Err);
        Box::pin(async move { result })
    }

    fn read(&self, hash: ContentHash, range: Range<u64>) -> PortFuture<'_, Box<dyn ByteStream>> {
        self.record(Call::Read(hash, range));
        Box::pin(async { Ok(Box::new(Chunks::of(b"%PDF-")) as Box<dyn ByteStream>) })
    }

    fn remove(&self, _: ContentHash) -> PortFuture<'_, ()> {
        Box::pin(async { Ok(()) })
    }

    fn check(&self, hash: ContentHash) -> PortFuture<'_, StoredState> {
        self.record(Call::Check(hash));
        let state = self
            .broken
            .iter()
            .find(|(broken, _)| *broken == hash)
            .map_or(StoredState::Intact, |(_, state)| *state);
        Box::pin(async move { Ok(state) })
    }
}

impl ScoreFileRepository for Recorder {
    fn attach<'a>(
        &'a self,
        upload: Upload<'a>,
        _: &'a dyn ScoreFileStore,
        event: AuditEvent,
    ) -> PortFuture<'a, ScoreFile> {
        self.record(Call::Attach(
            upload.version,
            upload.score_type,
            upload.format,
            upload.file.name.clone(),
            event,
        ));
        let result = self
            .attach_error
            .clone()
            .map_or_else(|| Ok(score_file(upload.version, upload.format)), Err);
        Box::pin(async move { result })
    }

    fn find(&self, id: ScoreFileId) -> PortFuture<'_, ScoreFile> {
        let found = (id == score_file(version(), ScoreFormat::Pdf).id).then(|| score_file(version(), ScoreFormat::Pdf));
        Box::pin(async move { found.ok_or(AppError::NotFound) })
    }

    fn versions(&self, work: MusicWorkId) -> PortFuture<'_, Vec<VersionSummary>> {
        let versions = vec![VersionSummary {
            id: version(),
            catalog_number: 1,
            score_files: vec![score_file(version(), ScoreFormat::Pdf)],
        }];
        let known = work == MusicWorkId::new(Uuid::from_u128(3));
        Box::pin(async move { known.then_some(versions).ok_or(AppError::NotFound) })
    }

    fn sweep<'a>(
        &'a self,
        now: SystemTime,
        unused_before: SystemTime,
        _: &'a dyn ScoreFileStore,
    ) -> PortFuture<'a, usize> {
        self.record(Call::Sweep(now, unused_before));
        Box::pin(async { Ok(2) })
    }

    fn stored(&self) -> PortFuture<'_, Vec<ContentHash>> {
        Box::pin(async { Ok(vec![hash(1), hash(2), hash(3)]) })
    }
}

fn version() -> VersionId {
    VersionId::new(Uuid::from_u128(5))
}

fn actor(role: Role) -> Actor {
    Actor {
        member: MemberId::new(Uuid::from_u128(7)),
        role,
    }
}

fn upload(recorder: &Recorder, role: Role, bytes: &[u8]) -> Result<ScoreFile, AppError> {
    let mut bytes = Chunks::of(bytes);
    block_on(upload_score_file(
        recorder,
        recorder,
        &Fixed,
        &actor(role),
        version(),
        ScoreType::Staff,
        &mut bytes,
    ))
}

#[test]
fn an_editor_uploads_a_pdf_as_the_versions_score_file_with_an_activity_record() {
    let recorder = Recorder::default();
    let uploaded = upload(&recorder, Role::Editor, b"%PDF-1.7 ...");
    assert_eq!(uploaded, Ok(score_file(version(), ScoreFormat::Pdf)));
    let event = AuditEvent {
        member: Some(actor(Role::Editor).member),
        action: AuditAction::ScoreFileUploaded,
        occurred_at: Fixed.now(),
    };
    assert_eq!(
        recorder.calls(),
        vec![
            Call::Stage(SCORE_FILE_MAX_BYTES),
            Call::Attach(
                version(),
                ScoreType::Staff,
                ScoreFormat::Pdf,
                "staged-1".to_owned(),
                event
            ),
        ]
    );
}

#[test]
fn a_viewer_uploads_nothing_and_no_byte_is_read() {
    let recorder = Recorder::default();
    let mut bytes = Chunks::of(b"%PDF-");
    let uploaded = block_on(upload_score_file(
        &recorder,
        &recorder,
        &Fixed,
        &actor(Role::Viewer),
        version(),
        ScoreType::Staff,
        &mut bytes,
    ));
    assert_eq!(uploaded, Err(AppError::Forbidden));
    assert_eq!((recorder.calls(), bytes.read), (vec![], 0));
}

#[test]
fn a_file_that_is_not_a_pdf_is_discarded() {
    let recorder = Recorder::default();
    let uploaded = upload(&recorder, Role::Administrator, b"PK\x03\x04 a zip file");
    assert_eq!(uploaded, Err(AppError::UnsupportedFormat));
    assert_eq!(
        recorder.calls(),
        vec![Call::Stage(SCORE_FILE_MAX_BYTES), Call::Discard("staged-1".to_owned())]
    );
}

#[test]
fn a_failed_attach_discards_the_staged_file() {
    let recorder = Recorder {
        attach_error: Some(AppError::NotFound),
        ..Recorder::default()
    };
    let uploaded = upload(&recorder, Role::Editor, b"%PDF-1.7");
    assert_eq!(uploaded, Err(AppError::NotFound));
    assert_eq!(recorder.calls().last(), Some(&Call::Discard("staged-1".to_owned())));
}

#[test]
fn reads_the_range_of_the_score_files_hash() {
    let recorder = Recorder::default();
    let file = block_on(get_score_file(&recorder, score_file(version(), ScoreFormat::Pdf).id)).unwrap();
    let mut bytes = block_on(read_score_file(&recorder, &file, 2..5)).unwrap();
    assert_eq!(block_on(bytes.next_chunk()), Ok(Some(b"%PDF-".to_vec())));
    assert_eq!(recorder.calls(), vec![Call::Read(hash(1), 2..5)]);
    assert_eq!(
        block_on(get_score_file(&recorder, ScoreFileId::new(Uuid::nil()))),
        Err(AppError::NotFound)
    );
}

#[test]
fn lists_the_versions_of_a_known_work() {
    let recorder = Recorder::default();
    let versions = block_on(list_versions(&recorder, MusicWorkId::new(Uuid::from_u128(3)))).unwrap();
    assert_eq!(versions.len(), 1);
    assert_eq!(
        block_on(list_versions(&recorder, MusicWorkId::new(Uuid::nil()))),
        Err(AppError::NotFound)
    );
}

#[test]
fn sweeps_the_staged_files_older_than_an_hour_and_the_files_unused_for_24_hours() {
    let recorder = Recorder::default();
    assert_eq!(block_on(sweep_unused_files(&recorder, &recorder, &Fixed)), Ok(2));
    assert_eq!(
        recorder.calls(),
        vec![
            Call::DiscardStagedBefore(NOW + Duration::from_hours(99)),
            Call::Sweep(Fixed.now(), NOW + Duration::from_hours(76))
        ]
    );
}

#[test]
fn a_failed_discard_of_staged_files_still_sweeps_the_unused_files() {
    let failure = AppError::Unavailable("permission denied".to_owned());
    let recorder = Recorder {
        staged_error: Some(failure.clone()),
        ..Recorder::default()
    };
    assert_eq!(block_on(sweep_unused_files(&recorder, &recorder, &Fixed)), Err(failure));
    assert!(matches!(recorder.calls().last(), Some(Call::Sweep(..))));
}

#[test]
fn check_storage_lists_each_missing_or_changed_file() {
    let recorder = Recorder {
        broken: vec![(hash(2), StoredState::Missing), (hash(3), StoredState::Changed)],
        ..Recorder::default()
    };
    assert_eq!(
        block_on(check_storage(&recorder, &recorder)),
        Ok(vec![(hash(2), StoredState::Missing), (hash(3), StoredState::Changed)])
    );
    assert_eq!(
        recorder.calls(),
        vec![Call::Check(hash(1)), Call::Check(hash(2)), Call::Check(hash(3))]
    );
}
