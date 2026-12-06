//! Infrastructure layer: adapters for the ports of the application layer.

use application::{AppError, SongRepository};
use domain::{Song, SongTitle};
use sqlx::PgPool;
use uuid::Uuid;

pub static MIGRATOR: sqlx::migrate::Migrator = sqlx::migrate!("../../migrations");

#[derive(Clone)]
pub struct PgSongRepository {
    pool: PgPool,
}

impl PgSongRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

fn storage(error: sqlx::Error) -> AppError {
    AppError::Storage(error.to_string())
}

fn to_song(id: Uuid, title: String) -> Result<Song, AppError> {
    Ok(Song { id, title: SongTitle::parse(&title)? })
}

impl SongRepository for PgSongRepository {
    async fn find(&self, id: Uuid) -> Result<Option<Song>, AppError> {
        let row = sqlx::query!("select id, title from song where id = $1", id)
            .fetch_optional(&self.pool)
            .await
            .map_err(storage)?;
        row.map(|r| to_song(r.id, r.title)).transpose()
    }

    async fn insert(&self, title: SongTitle) -> Result<Song, AppError> {
        let row = sqlx::query!(
            "insert into song (title) values ($1) returning id, title",
            title.as_str()
        )
        .fetch_one(&self.pool)
        .await
        .map_err(storage)?;
        to_song(row.id, row.title)
    }
}

pub async fn connect(url: &str) -> Result<PgSongRepository, Box<dyn std::error::Error + Send + Sync>> {
    let pool = PgPool::connect(url).await?;
    MIGRATOR.run(&pool).await?;
    Ok(PgSongRepository::new(pool))
}
