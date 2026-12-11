use std::ops::Range;
use std::time::{Duration, SystemTime};

use domain::audit::{AuditAction, AuditEvent};
use domain::library::{ContentHash, SCORE_FILE_MAX_BYTES, ScoreFile, ScoreFormat, ScoreType, VersionSummary};
use domain::shared::{Actor, MusicWorkId, ScoreFileId, VersionId};

use crate::clock::Clock;
use crate::error::{AppError, PortFuture};
use crate::library::may_edit_library;

/// How long the store keeps a file that no score file uses, so that a database backup made before still finds its
/// files (docs/architecture/architecture.md#樂譜檔儲存, rule 7).
pub const UNUSED_FILE_RETENTION: Duration = Duration::from_hours(24);
/// How long the store keeps a staged file. An upload ends within the 30-second request timeout, so an older staged
/// file belongs to an upload that a timeout, a closed connection or a stopped server cut off.
pub const STAGED_FILE_RETENTION: Duration = Duration::from_hours(1);

/// Bytes that arrive a chunk at a time. `None` ends them.
pub trait ByteStream: Send {
    fn next_chunk(&mut self) -> PortFuture<'_, Option<Vec<u8>>>;
}

/// An uploaded file that the store holds apart until `keep` moves it to its hash.
#[derive(Debug, PartialEq, Eq)]
pub struct StagedFile {
    /// The store's name for the staged file.
    pub name: String,
    pub hash: ContentHash,
    pub size: u64,
    /// Up to `ScoreFormat::SIGNATURE_BYTES` first bytes of the file.
    pub first_bytes: Vec<u8>,
}

/// What `ScoreFileStore::check` finds for a hash.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StoredState {
    Intact,
    Missing,
    /// The file's content no longer has the hash.
    Changed,
}

/// The files of score files, each under the SHA-256 of its content. A stored file never changes.
pub trait ScoreFileStore: Send + Sync {
    /// Writes the bytes to a new staged file and hashes them. Fails with `AppError::TooLarge`, and keeps nothing, once
    /// the bytes pass `limit`.
    fn stage<'a>(&'a self, bytes: &'a mut dyn ByteStream, limit: u64) -> PortFuture<'a, StagedFile>;
    /// Moves the staged file to its hash. When the store holds the hash already, deletes the staged file.
    fn keep<'a>(&'a self, staged: &'a StagedFile) -> PortFuture<'a, ()>;
    fn discard(&self, staged: StagedFile) -> PortFuture<'_, ()>;
    /// Deletes each staged file last written before `before`.
    fn discard_staged_before(&self, before: SystemTime) -> PortFuture<'_, ()>;
    /// The bytes of the file in `range`, which lies within the file.
    fn read(&self, hash: ContentHash, range: Range<u64>) -> PortFuture<'_, Box<dyn ByteStream>>;
    /// Deletes the file. Deleting a file that is not there succeeds.
    fn remove(&self, hash: ContentHash) -> PortFuture<'_, ()>;
    fn check(&self, hash: ContentHash) -> PortFuture<'_, StoredState>;
}

/// What an upload stores: the version's file of the score type, in the format the content has.
pub struct Upload<'a> {
    pub version: VersionId,
    pub score_type: ScoreType,
    pub format: ScoreFormat,
    pub file: &'a StagedFile,
}

/// The score files' metadata. The database records which hashes the store holds, so the methods that add or delete
/// a file take the store and change it in the same transaction.
pub trait ScoreFileRepository: Send + Sync {
    /// Keeps the staged file in the store and makes it the version's file of the score type and format, replacing
    /// the file before, with the event in the activity log. Fails with `AppError::NotFound` when no version has the
    /// ID.
    fn attach<'a>(
        &'a self,
        upload: Upload<'a>,
        store: &'a dyn ScoreFileStore,
        event: AuditEvent,
    ) -> PortFuture<'a, ScoreFile>;
    /// Fails with `AppError::NotFound` when no score file has the ID.
    fn find(&self, id: ScoreFileId) -> PortFuture<'_, ScoreFile>;
    /// The work's versions in catalog number order. Fails with `AppError::NotFound` when no work has the ID.
    fn versions(&self, work: MusicWorkId) -> PortFuture<'_, Vec<VersionSummary>>;
    /// Marks each stored file that no score file uses as unused at `now`, then deletes from the store each file that
    /// has been unused since `unused_before`. Resolves to the number of files it deleted.
    fn sweep<'a>(
        &'a self,
        now: SystemTime,
        unused_before: SystemTime,
        store: &'a dyn ScoreFileStore,
    ) -> PortFuture<'a, usize>;
    /// Every hash the store should hold.
    fn stored(&self) -> PortFuture<'_, Vec<ContentHash>>;
}

/// Stores the bytes as the version's score file of the score type, replacing the one before.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, before it reads any byte;
/// `AppError::TooLarge` when the bytes pass `SCORE_FILE_MAX_BYTES`; `AppError::UnsupportedFormat` when the bytes are
/// not a PDF; `AppError::NotFound` when no version has the ID; or a port's error.
pub async fn upload_score_file(
    repository: &dyn ScoreFileRepository,
    store: &dyn ScoreFileStore,
    clock: &dyn Clock,
    actor: &Actor,
    version: VersionId,
    score_type: ScoreType,
    bytes: &mut dyn ByteStream,
) -> Result<ScoreFile, AppError> {
    may_edit_library(actor).then_some(()).ok_or(AppError::Forbidden)?;
    let staged = store.stage(bytes, SCORE_FILE_MAX_BYTES).await?;
    let Some(format) = ScoreFormat::detect(&staged.first_bytes) else {
        store.discard(staged).await?;
        return Err(AppError::UnsupportedFormat);
    };
    let event = AuditEvent {
        member: Some(actor.member),
        action: AuditAction::ScoreFileUploaded,
        occurred_at: clock.now(),
    };
    let upload = Upload {
        version,
        score_type,
        format,
        file: &staged,
    };
    let attached = repository.attach(upload, store, event).await;
    if attached.is_err() {
        store.discard(staged).await?;
    }
    attached
}

/// Reads one score file's metadata.
///
/// # Errors
///
/// Returns `AppError::NotFound` when no score file has the ID, or the repository's error.
pub async fn get_score_file(repository: &dyn ScoreFileRepository, id: ScoreFileId) -> Result<ScoreFile, AppError> {
    repository.find(id).await
}

/// The bytes of the score file in `range`, which lies within the file.
///
/// # Errors
///
/// Returns the store's error.
pub async fn read_score_file(
    store: &dyn ScoreFileStore,
    file: &ScoreFile,
    range: Range<u64>,
) -> Result<Box<dyn ByteStream>, AppError> {
    store.read(file.hash, range).await
}

/// Lists the versions of a music work with their score files.
///
/// # Errors
///
/// Returns `AppError::NotFound` when no work has the ID, or the repository's error.
pub async fn list_versions(
    repository: &dyn ScoreFileRepository,
    work: MusicWorkId,
) -> Result<Vec<VersionSummary>, AppError> {
    repository.versions(work).await
}

/// Deletes the staged files older than `STAGED_FILE_RETENTION` and the stored files that no score file has used for
/// `UNUSED_FILE_RETENTION`, and resolves to the number of stored files it deleted.
///
/// # Errors
///
/// Returns a port's error, after it has tried both deletions.
pub async fn sweep_unused_files(
    repository: &dyn ScoreFileRepository,
    store: &dyn ScoreFileStore,
    clock: &dyn Clock,
) -> Result<usize, AppError> {
    let now = clock.now();
    let before = |age| now.checked_sub(age).unwrap_or(SystemTime::UNIX_EPOCH);
    // A staged file the store cannot delete must not keep the unused files from being deleted.
    let discarded = store.discard_staged_before(before(STAGED_FILE_RETENTION)).await;
    let deleted = repository.sweep(now, before(UNUSED_FILE_RETENTION), store).await;
    discarded.and(deleted)
}

/// Each hash the store should hold but does not hold intact, with what the store found.
///
/// # Errors
///
/// Returns a port's error.
pub async fn check_storage(
    repository: &dyn ScoreFileRepository,
    store: &dyn ScoreFileStore,
) -> Result<Vec<(ContentHash, StoredState)>, AppError> {
    let mut broken = Vec::new();
    for hash in repository.stored().await? {
        let state = store.check(hash).await?;
        if state != StoredState::Intact {
            broken.push((hash, state));
        }
    }
    Ok(broken)
}

#[cfg(test)]
mod tests;
