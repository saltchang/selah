use std::path::Path;
use std::time::Duration;

use application::library::score_file::{ByteStream, StagedFile, StoredState};
use domain::audit::AuditAction;
use domain::shared::MemberId;

use super::*;
use crate::library::file_store::FsScoreFileStore;

const NOW: SystemTime = SystemTime::UNIX_EPOCH;
const HOUR: Duration = Duration::from_hours(1);

/// A store under `target/`, which the test deletes when it ends.
struct TestStore {
    root: std::path::PathBuf,
    store: FsScoreFileStore,
}

impl TestStore {
    fn new() -> Self {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../target/score-file-store-tests")
            .join(format!("{}-{:?}", std::process::id(), std::thread::current().id()));
        Self {
            store: FsScoreFileStore::new(root.clone()),
            root,
        }
    }
}

impl Drop for TestStore {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

struct Once(Option<Vec<u8>>);

impl ByteStream for Once {
    fn next_chunk(&mut self) -> PortFuture<'_, Option<Vec<u8>>> {
        let chunk = self.0.take();
        Box::pin(async move { Ok(chunk) })
    }
}

struct Library {
    member: MemberId,
    version: VersionId,
}

async fn library(pool: &PgPool) -> Library {
    let member =
        sqlx::query_scalar!("INSERT INTO member (email, role) VALUES ('editor@example.com', 'editor') RETURNING id")
            .fetch_one(pool)
            .await
            .unwrap();
    let work = sqlx::query_scalar!("INSERT INTO music_work (title) VALUES ('Amazing Grace') RETURNING id")
        .fetch_one(pool)
        .await
        .unwrap();
    let version = sqlx::query_scalar!(
        "INSERT INTO version (music_work_id, catalog_number) VALUES ($1, 1) RETURNING id",
        work
    )
    .fetch_one(pool)
    .await
    .unwrap();
    Library {
        member: MemberId::new(member),
        version: VersionId::new(version),
    }
}

async fn staged(store: &FsScoreFileStore, content: &[u8]) -> StagedFile {
    store.stage(&mut Once(Some(content.to_vec())), 1000).await.unwrap()
}

async fn upload(
    repository: &PgScoreFileRepository,
    store: &FsScoreFileStore,
    library: &Library,
    version: VersionId,
    content: &[u8],
) -> Result<ScoreFile, AppError> {
    let file = staged(store, content).await;
    let format = ScoreFormat::detect(&file.first_bytes).unwrap();
    let event = AuditEvent {
        member: Some(library.member),
        action: AuditAction::ScoreFileUploaded,
        occurred_at: NOW,
    };
    let upload = Upload {
        version,
        score_type: ScoreType::Staff,
        format,
        file: &file,
    };
    repository.attach(upload, store, event).await
}

#[sqlx::test]
async fn attach_keeps_the_file_and_records_it_with_an_activity_record(pool: PgPool) {
    let test = TestStore::new();
    let library = library(&pool).await;
    let repository = PgScoreFileRepository::new(pool.clone());
    let file = upload(&repository, &test.store, &library, library.version, b"%PDF-one")
        .await
        .unwrap();
    assert_eq!((file.version, file.size), (library.version, 8));
    assert_eq!(repository.find(file.id).await, Ok(file.clone()));
    assert_eq!(test.store.check(file.hash).await, Ok(StoredState::Intact));
    let record = sqlx::query!("SELECT action, target_id FROM audit_event")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(
        (record.action.as_str(), record.target_id),
        ("score_file.uploaded", Some(file.id.as_uuid()))
    );
}

#[sqlx::test]
async fn a_version_keeps_one_file_of_each_format_for_a_score_type(pool: PgPool) {
    let test = TestStore::new();
    let library = library(&pool).await;
    let repository = PgScoreFileRepository::new(pool);
    let mut ids = std::collections::BTreeSet::new();
    let mxl = b"PK\x03\x04\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\x09\0\0\0score.xml";
    let contents: [&[u8]; 4] = [b"%PDF-one", b"<score-partwise/>", mxl, b"MThd\0\0\0\x06"];
    for content in contents {
        let file = upload(&repository, &test.store, &library, library.version, content)
            .await
            .unwrap();
        assert_eq!(repository.find(file.id).await, Ok(file.clone()));
        ids.insert(file.id.as_uuid());
    }
    assert_eq!(ids.len(), 4);
}

#[sqlx::test]
async fn attach_to_a_missing_version_is_not_found(pool: PgPool) {
    let test = TestStore::new();
    let library = library(&pool).await;
    let repository = PgScoreFileRepository::new(pool);
    let missing = VersionId::new(Uuid::nil());
    let uploaded = upload(&repository, &test.store, &library, missing, b"%PDF-x").await;
    assert_eq!(uploaded, Err(AppError::NotFound));
    assert_eq!(repository.stored().await, Ok(vec![]));
    let hash = staged(&test.store, b"%PDF-x").await.hash;
    assert_eq!(test.store.check(hash).await, Ok(StoredState::Missing));
}

#[sqlx::test]
async fn a_replaced_file_stays_for_24_hours_then_the_sweep_deletes_it(pool: PgPool) {
    let test = TestStore::new();
    let library = library(&pool).await;
    let repository = PgScoreFileRepository::new(pool);
    let old = upload(&repository, &test.store, &library, library.version, b"%PDF-old")
        .await
        .unwrap();
    let new = upload(&repository, &test.store, &library, library.version, b"%PDF-new")
        .await
        .unwrap();
    assert_eq!(
        (new.id, repository.find(old.id).await.unwrap().hash),
        (old.id, new.hash)
    );
    let sweep = |now: SystemTime| repository.sweep(now, now - 24 * HOUR, &test.store);
    assert_eq!(sweep(NOW + 100 * HOUR).await, Ok(0));
    assert_eq!(sweep(NOW + 123 * HOUR).await, Ok(0));
    assert_eq!(test.store.check(old.hash).await, Ok(StoredState::Intact));
    assert_eq!(sweep(NOW + 124 * HOUR).await, Ok(1));
    assert_eq!(test.store.check(old.hash).await, Ok(StoredState::Missing));
    assert_eq!(test.store.check(new.hash).await, Ok(StoredState::Intact));
    assert_eq!(repository.stored().await, Ok(vec![new.hash]));
}

#[sqlx::test]
async fn the_sweep_clears_the_mark_of_a_file_in_use(pool: PgPool) {
    let test = TestStore::new();
    let library = library(&pool).await;
    let repository = PgScoreFileRepository::new(pool.clone());
    let first = upload(&repository, &test.store, &library, library.version, b"%PDF-a")
        .await
        .unwrap();
    // A mark that a sweep wrote while an upload of the same content was committing.
    sqlx::query!("UPDATE stored_file SET unused_since = $1", OffsetDateTime::from(NOW))
        .execute(&pool)
        .await
        .unwrap();
    let sweep = |now: SystemTime| repository.sweep(now, now - 24 * HOUR, &test.store);
    assert_eq!(sweep(NOW + 99 * HOUR).await, Ok(0));
    upload(&repository, &test.store, &library, library.version, b"%PDF-b")
        .await
        .unwrap();
    assert_eq!(sweep(NOW + 100 * HOUR).await, Ok(0));
    assert_eq!(test.store.check(first.hash).await, Ok(StoredState::Intact));
}

#[sqlx::test]
async fn uploading_an_unused_files_content_again_keeps_it(pool: PgPool) {
    let test = TestStore::new();
    let library = library(&pool).await;
    let repository = PgScoreFileRepository::new(pool);
    let first = upload(&repository, &test.store, &library, library.version, b"%PDF-a")
        .await
        .unwrap();
    upload(&repository, &test.store, &library, library.version, b"%PDF-b")
        .await
        .unwrap();
    repository.sweep(NOW, NOW - 24 * HOUR, &test.store).await.unwrap();
    upload(&repository, &test.store, &library, library.version, b"%PDF-a")
        .await
        .unwrap();
    let later = NOW + 48 * HOUR;
    assert_eq!(repository.sweep(later, later - 24 * HOUR, &test.store).await, Ok(0));
    assert_eq!(test.store.check(first.hash).await, Ok(StoredState::Intact));
}

#[sqlx::test]
async fn a_missing_score_file_is_not_found(pool: PgPool) {
    let missing = PgScoreFileRepository::new(pool)
        .find(ScoreFileId::new(Uuid::nil()))
        .await;
    assert_eq!(missing, Err(AppError::NotFound));
}
