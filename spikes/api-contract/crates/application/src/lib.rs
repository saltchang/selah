//! Application layer: use cases and the ports they need. It depends only on the domain layer.

use domain::{DomainError, Song, SongTitle};
use uuid::Uuid;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("song {0} does not exist")]
    NotFound(Uuid),
    #[error(transparent)]
    Invalid(#[from] DomainError),
    #[error("storage failed: {0}")]
    Storage(String),
}

pub trait SongRepository: Send + Sync {
    fn find(&self, id: Uuid) -> impl Future<Output = Result<Option<Song>, AppError>> + Send;
    fn insert(&self, title: SongTitle) -> impl Future<Output = Result<Song, AppError>> + Send;
}

pub async fn get_song(repo: &impl SongRepository, id: Uuid) -> Result<Song, AppError> {
    repo.find(id).await?.ok_or(AppError::NotFound(id))
}

pub async fn create_song(repo: &impl SongRepository, raw_title: &str) -> Result<Song, AppError> {
    let title = SongTitle::parse(raw_title)?;
    repo.insert(title).await
}
