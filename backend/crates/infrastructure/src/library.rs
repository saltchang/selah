use application::error::{AppError, PortFuture};
use application::library::MusicWorkRepository;
use domain::library::{MusicWorkSummary, WorkTitle};
use domain::shared::MusicWorkId;
use sqlx::PgPool;
use uuid::Uuid;

use crate::postgres::to_app_error;

pub struct PgMusicWorkRepository {
    pool: PgPool,
}

impl PgMusicWorkRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn fetch(&self, after: Option<MusicWorkId>, count: usize) -> Result<Vec<MusicWorkSummary>, AppError> {
        let count = i64::try_from(count).map_err(|error| AppError::Unexpected(error.to_string()))?;
        let rows = sqlx::query!(
            r#"
            SELECT w.id, w.title, (SELECT count(*) FROM version v WHERE v.music_work_id = w.id) AS "version_count!"
            FROM music_work w
            WHERE w.id > coalesce($1, '00000000-0000-0000-0000-000000000000'::uuid)
            ORDER BY w.id
            LIMIT $2
            "#,
            after.map(MusicWorkId::as_uuid),
            count,
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|error| to_app_error(&error))?;
        rows.into_iter()
            .map(|row| summary(row.id, &row.title, row.version_count))
            .collect()
    }
}

fn summary(id: Uuid, title: &str, version_count: i64) -> Result<MusicWorkSummary, AppError> {
    let title =
        WorkTitle::parse(title).map_err(|_| AppError::Unexpected(format!("music work {id} has an invalid title")))?;
    let version_count = u32::try_from(version_count).map_err(|error| AppError::Unexpected(error.to_string()))?;
    Ok(MusicWorkSummary {
        id: MusicWorkId::new(id),
        title,
        version_count,
    })
}

impl MusicWorkRepository for PgMusicWorkRepository {
    fn list(&self, after: Option<MusicWorkId>, count: usize) -> PortFuture<'_, Vec<MusicWorkSummary>> {
        Box::pin(self.fetch(after, count))
    }
}

#[cfg(test)]
mod tests;
