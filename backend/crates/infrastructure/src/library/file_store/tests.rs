use std::os::unix::fs::PermissionsExt;

use super::*;

/// A new store under `target/`, which the test deletes when it ends.
struct TestStore {
    store: FsScoreFileStore,
}

impl TestStore {
    fn new() -> Self {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../target/score-file-store-tests")
            .join(format!("{}-{:?}", std::process::id(), std::thread::current().id()));
        Self {
            store: FsScoreFileStore::new(root),
        }
    }
}

impl Drop for TestStore {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.store.root);
    }
}

struct Chunks(Vec<Vec<u8>>);

impl ByteStream for Chunks {
    fn next_chunk(&mut self) -> PortFuture<'_, Option<Vec<u8>>> {
        let chunk = (!self.0.is_empty()).then(|| self.0.remove(0));
        Box::pin(async move { Ok(chunk) })
    }
}

fn sha256(bytes: &[u8]) -> ContentHash {
    let mut context = Context::new(&SHA256);
    context.update(bytes);
    content_hash(context)
}

async fn read_all(mut bytes: Box<dyn ByteStream>) -> Vec<u8> {
    let mut all = Vec::new();
    while let Some(chunk) = bytes.next_chunk().await.unwrap() {
        all.extend(chunk);
    }
    all
}

async fn stage(store: &FsScoreFileStore, chunks: &[&[u8]], limit: u64) -> Result<StagedFile, AppError> {
    let mut bytes = Chunks(chunks.iter().map(|chunk| chunk.to_vec()).collect());
    store.stage(&mut bytes, limit).await
}

fn staged_names(store: &FsScoreFileStore) -> Vec<String> {
    std::fs::read_dir(store.staging()).map_or_default(|entries| {
        entries
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect()
    })
}

#[tokio::test]
async fn stages_the_bytes_with_their_hash_size_and_first_and_last_bytes() {
    let test = TestStore::new();
    let body = [b'a'; ScoreFormat::SIGNATURE_BYTES];
    let staged = stage(&test.store, &[b"%P", b"DF-", &body], 5000).await.unwrap();
    let whole = [b"%PDF-".as_slice(), &body].concat();
    assert_eq!(staged.hash, sha256(&whole));
    assert_eq!(staged.size, 4101);
    assert_eq!(staged.first_bytes, whole[..ScoreFormat::SIGNATURE_BYTES]);
    assert_eq!(staged.last_bytes, whole);
    assert_eq!(staged_names(&test.store), vec![staged.name]);
}

#[tokio::test]
async fn keeps_only_the_last_bytes_of_a_file_longer_than_a_zip_directory() {
    let test = TestStore::new();
    let body = vec![b'a'; ScoreFormat::DIRECTORY_BYTES];
    let staged = stage(&test.store, &[b"start", &body, b"end"], 100_000).await.unwrap();
    let whole = [b"start".as_slice(), &body, b"end"].concat();
    assert_eq!(staged.last_bytes, whole[8..]);
}

#[tokio::test]
async fn bytes_past_the_limit_leave_nothing_staged() {
    let test = TestStore::new();
    let staged = stage(&test.store, &[b"12345", b"6"], 5).await;
    assert_eq!(staged, Err(AppError::TooLarge));
    assert_eq!(staged_names(&test.store), Vec::<String>::new());
}

#[tokio::test]
async fn keeps_the_staged_file_under_its_hash_and_reads_a_range() {
    let test = TestStore::new();
    let staged = stage(&test.store, &[b"%PDF-1.7 body"], 100).await.unwrap();
    test.store.keep(&staged).await.unwrap();
    assert_eq!(staged_names(&test.store), Vec::<String>::new());
    let range = test.store.read(staged.hash, 5..8).await.unwrap();
    assert_eq!(read_all(range).await, b"1.7");
    let whole = test.store.read(staged.hash, 0..13).await.unwrap();
    assert_eq!(read_all(whole).await, b"%PDF-1.7 body");
}

#[tokio::test]
async fn keeping_a_hash_the_store_holds_drops_the_staged_copy() {
    let test = TestStore::new();
    let first = stage(&test.store, &[b"same"], 100).await.unwrap();
    test.store.keep(&first).await.unwrap();
    let second = stage(&test.store, &[b"same"], 100).await.unwrap();
    test.store.keep(&second).await.unwrap();
    assert_eq!(staged_names(&test.store), Vec::<String>::new());
    assert_eq!(test.store.check(first.hash).await, Ok(StoredState::Intact));
}

#[tokio::test]
async fn discards_a_staged_file() {
    let test = TestStore::new();
    let staged = stage(&test.store, &[b"x"], 100).await.unwrap();
    test.store.discard(staged).await.unwrap();
    assert_eq!(staged_names(&test.store), Vec::<String>::new());
}

#[tokio::test]
async fn discards_only_the_staged_files_written_before_the_time() {
    let test = TestStore::new();
    assert_eq!(test.store.discard_staged_before(SystemTime::now()).await, Ok(()));
    let staged = stage(&test.store, &[b"x"], 100).await.unwrap();
    test.store.discard_staged_before(SystemTime::UNIX_EPOCH).await.unwrap();
    assert_eq!(staged_names(&test.store), vec![staged.name]);
    let later = SystemTime::now() + Duration::from_secs(1);
    test.store.discard_staged_before(later).await.unwrap();
    assert_eq!(staged_names(&test.store), Vec::<String>::new());
}

#[tokio::test]
async fn check_finds_a_missing_and_a_changed_file() {
    let test = TestStore::new();
    let staged = stage(&test.store, &[b"%PDF-1.7"], 100).await.unwrap();
    test.store.keep(&staged).await.unwrap();
    std::fs::write(test.store.path_of(staged.hash), b"%PDF-1.8").unwrap();
    assert_eq!(test.store.check(staged.hash).await, Ok(StoredState::Changed));
    test.store.remove(staged.hash).await.unwrap();
    assert_eq!(test.store.check(staged.hash).await, Ok(StoredState::Missing));
    assert_eq!(test.store.remove(staged.hash).await, Ok(()));
}

#[tokio::test]
async fn a_store_it_cannot_write_is_unavailable() {
    let test = TestStore::new();
    std::fs::create_dir_all(&test.store.root).unwrap();
    std::fs::set_permissions(&test.store.root, std::fs::Permissions::from_mode(0o500)).unwrap();
    let staged = stage(&test.store, &[b"%PDF-"], 100).await;
    std::fs::set_permissions(&test.store.root, std::fs::Permissions::from_mode(0o700)).unwrap();
    assert!(matches!(staged, Err(AppError::Unavailable(_))), "{staged:?}");
    let read = test.store.read(sha256(b"absent"), 0..1).await.err();
    assert!(matches!(read, Some(AppError::Unavailable(_))), "{read:?}");
}
