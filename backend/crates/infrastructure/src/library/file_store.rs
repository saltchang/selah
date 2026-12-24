use std::io::{ErrorKind, SeekFrom};
use std::ops::Range;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use application::error::{AppError, PortFuture};
use application::library::score_file::{ByteStream, ScoreFileStore, StagedFile, StoredState};
use aws_lc_rs::digest::{Context, SHA256};
use domain::library::{ContentHash, ScoreFormat};
use tokio::fs::{self, File};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt, Take};
use uuid::Uuid;

/// How long one file system call may take before the store reports it unavailable.
const CALL_TIMEOUT: Duration = Duration::from_secs(5);
const READ_CHUNK_BYTES: usize = 64 * 1024;

/// The score file store on a local file system. A file lives at `files/<first 2 hex digits>/<hash in hex>` under
/// the root, and an upload at `staging/<random name>` until `keep` renames it, so a stored file is complete or absent.
pub struct FsScoreFileStore {
    root: PathBuf,
}

impl FsScoreFileStore {
    #[must_use]
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    /// The path of the hash's file, which `selah check-storage` names.
    #[must_use]
    pub fn path_of(&self, hash: ContentHash) -> PathBuf {
        let hex = hash.to_hex();
        self.root.join("files").join(&hex[..2]).join(hex)
    }

    fn staging(&self) -> PathBuf {
        self.root.join("staging")
    }

    async fn write_staged(&self, bytes: &mut dyn ByteStream, limit: u64) -> Result<StagedFile, AppError> {
        within_timeout(fs::create_dir_all(self.staging())).await?;
        let mut random = [0; 16];
        aws_lc_rs::rand::fill(&mut random).map_err(|_| AppError::Unexpected("no random bytes".to_owned()))?;
        let name = Uuid::from_bytes(random).simple().to_string();
        let path = self.staging().join(&name);
        let written = write(&path, name, bytes, limit).await;
        if written.is_err() {
            remove_if_present(&path).await?;
        }
        written
    }

    async fn move_into_place(&self, staged: &StagedFile) -> Result<(), AppError> {
        let path = self.path_of(staged.hash);
        let staged_path = self.staging().join(&staged.name);
        if within_timeout(fs::try_exists(&path)).await? {
            return remove_if_present(&staged_path).await;
        }
        let directory = path.parent().unwrap_or(&self.root);
        within_timeout(fs::create_dir_all(directory)).await?;
        within_timeout(fs::rename(staged_path, path)).await
    }

    async fn remove_staged_before(&self, before: SystemTime) -> Result<(), AppError> {
        let mut entries = match in_time(fs::read_dir(self.staging())).await? {
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(()),
            listed => listed.map_err(|error| unavailable(&error))?,
        };
        while let Some(entry) = within_timeout(entries.next_entry()).await? {
            let written = within_timeout(entry.metadata()).await?.modified();
            if written.map_err(|error| unavailable(&error))? < before {
                remove_if_present(&entry.path()).await?;
            }
        }
        Ok(())
    }

    async fn open(&self, hash: ContentHash, range: Range<u64>) -> Result<Box<dyn ByteStream>, AppError> {
        let mut file = within_timeout(File::open(self.path_of(hash))).await?;
        within_timeout(file.seek(SeekFrom::Start(range.start))).await?;
        Ok(Box::new(FileChunks {
            file: file.take(range.end - range.start),
        }))
    }

    async fn state_of(&self, hash: ContentHash) -> Result<StoredState, AppError> {
        let file = match in_time(File::open(self.path_of(hash))).await? {
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(StoredState::Missing),
            opened => opened.map_err(|error| unavailable(&error))?,
        };
        let mut chunks = FileChunks {
            file: file.take(u64::MAX),
        };
        let mut context = Context::new(&SHA256);
        while let Some(chunk) = chunks.read().await? {
            context.update(&chunk);
        }
        Ok(if content_hash(context) == hash {
            StoredState::Intact
        } else {
            StoredState::Changed
        })
    }
}

/// Writes the bytes to `path`, which is the staged file `name`.
async fn write(path: &Path, name: String, bytes: &mut dyn ByteStream, limit: u64) -> Result<StagedFile, AppError> {
    let mut file = within_timeout(File::create_new(path)).await?;
    let mut context = Context::new(&SHA256);
    let mut size: u64 = 0;
    let mut first_bytes = Vec::with_capacity(ScoreFormat::SIGNATURE_BYTES);
    let mut last_bytes = Vec::new();
    while let Some(chunk) = bytes.next_chunk().await? {
        size += chunk.len() as u64;
        if size > limit {
            return Err(AppError::TooLarge);
        }
        let wanted = ScoreFormat::SIGNATURE_BYTES.saturating_sub(first_bytes.len());
        first_bytes.extend(chunk.iter().take(wanted));
        last_bytes.extend_from_slice(&chunk);
        last_bytes.drain(..last_bytes.len().saturating_sub(ScoreFormat::DIRECTORY_BYTES));
        context.update(&chunk);
        file.write_all(&chunk).await.map_err(|error| unavailable(&error))?;
    }
    within_timeout(file.sync_all()).await?;
    Ok(StagedFile {
        name,
        hash: content_hash(context),
        size,
        first_bytes,
        last_bytes,
    })
}

fn content_hash(context: Context) -> ContentHash {
    let mut hash = [0; 32];
    hash.copy_from_slice(context.finish().as_ref());
    ContentHash(hash)
}

async fn remove_if_present(path: &Path) -> Result<(), AppError> {
    match in_time(fs::remove_file(path)).await? {
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        removed => removed.map_err(|error| unavailable(&error)),
    }
}

/// The call's result, or `AppError::Unavailable` when it fails or takes longer than `CALL_TIMEOUT`
/// (docs/architecture/architecture.md#可靠性, rule 1).
async fn within_timeout<T>(call: impl Future<Output = std::io::Result<T>>) -> Result<T, AppError> {
    in_time(call).await?.map_err(|error| unavailable(&error))
}

async fn in_time<T>(call: impl Future<Output = std::io::Result<T>>) -> Result<std::io::Result<T>, AppError> {
    tokio::time::timeout(CALL_TIMEOUT, call)
        .await
        .map_err(|_| AppError::Unavailable("the score file store did not answer in time".to_owned()))
}

fn unavailable(error: &std::io::Error) -> AppError {
    // The kind alone, so a log line never holds the store's path.
    AppError::Unavailable(error.kind().to_string())
}

struct FileChunks {
    file: Take<File>,
}

impl FileChunks {
    async fn read(&mut self) -> Result<Option<Vec<u8>>, AppError> {
        let mut chunk = vec![0; READ_CHUNK_BYTES];
        let read = within_timeout(self.file.read(&mut chunk)).await?;
        chunk.truncate(read);
        Ok((read > 0).then_some(chunk))
    }
}

impl ByteStream for FileChunks {
    fn next_chunk(&mut self) -> PortFuture<'_, Option<Vec<u8>>> {
        Box::pin(self.read())
    }
}

impl ScoreFileStore for FsScoreFileStore {
    fn stage<'a>(&'a self, bytes: &'a mut dyn ByteStream, limit: u64) -> PortFuture<'a, StagedFile> {
        Box::pin(self.write_staged(bytes, limit))
    }

    fn keep<'a>(&'a self, staged: &'a StagedFile) -> PortFuture<'a, ()> {
        Box::pin(self.move_into_place(staged))
    }

    fn discard(&self, staged: StagedFile) -> PortFuture<'_, ()> {
        Box::pin(async move { remove_if_present(&self.staging().join(staged.name)).await })
    }

    fn discard_staged_before(&self, before: SystemTime) -> PortFuture<'_, ()> {
        Box::pin(self.remove_staged_before(before))
    }

    fn read(&self, hash: ContentHash, range: Range<u64>) -> PortFuture<'_, Box<dyn ByteStream>> {
        Box::pin(self.open(hash, range))
    }

    fn remove(&self, hash: ContentHash) -> PortFuture<'_, ()> {
        Box::pin(async move { remove_if_present(&self.path_of(hash)).await })
    }

    fn check(&self, hash: ContentHash) -> PortFuture<'_, StoredState> {
        Box::pin(self.state_of(hash))
    }
}

#[cfg(test)]
mod tests;
