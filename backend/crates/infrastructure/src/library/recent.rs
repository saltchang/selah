use std::time::SystemTime;

use application::error::{AppError, PortFuture};
use application::library::recent::RecentVersionRepository;
use domain::library::{CatalogNumber, Language, MusicalKey, RecentVersion, VersionKind, WorkTitle};
use domain::shared::{MemberId, MusicWorkId, VersionId};
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::postgres::{limit, port};

pub struct PgRecentVersionRepository {
    pool: PgPool,
}

struct Row {
    id: Uuid,
    catalog_number: i32,
    kind: String,
    language: Option<String>,
    musical_key: Option<String>,
    music_work_id: Uuid,
    title: String,
}

impl PgRecentVersionRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn list(&self, member: MemberId, count: usize) -> Result<Vec<RecentVersion>, AppError> {
        let rows = sqlx::query_as!(
            Row,
            "SELECT v.id, v.catalog_number, v.kind, v.language, v.musical_key, v.music_work_id, w.title
             FROM recent_version r
             JOIN version v ON v.id = r.version_id
             JOIN music_work w ON w.id = v.music_work_id
             WHERE r.member_id = $1
             ORDER BY r.opened_at DESC, r.version_id
             LIMIT $2",
            member.as_uuid(),
            limit(count)?,
        )
        .fetch_all(&self.pool)
        .await;
        port(rows)?.into_iter().map(recent_version).collect()
    }

    async fn upsert(&self, member: MemberId, version: VersionId, at: SystemTime, keep: usize) -> Result<(), AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        // Two requests of one member would each keep the row of the other, which leaves more than `keep` rows.
        let locked = sqlx::query!(
            "SELECT id FROM member WHERE id = $1 FOR NO KEY UPDATE",
            member.as_uuid()
        )
        .fetch_optional(&mut *transaction)
        .await;
        port(locked)?;
        let recorded = sqlx::query!(
            "INSERT INTO recent_version (member_id, version_id, opened_at)
             SELECT $1, id, $3 FROM version WHERE id = $2
             ON CONFLICT (member_id, version_id) DO UPDATE SET opened_at = excluded.opened_at",
            member.as_uuid(),
            version.as_uuid(),
            OffsetDateTime::from(at),
        )
        .execute(&mut *transaction)
        .await;
        if port(recorded)?.rows_affected() == 0 {
            return Err(AppError::NotFound);
        }
        let dropped = sqlx::query!(
            "DELETE FROM recent_version WHERE member_id = $1 AND version_id IN (
                 SELECT version_id FROM recent_version WHERE member_id = $1
                 ORDER BY opened_at DESC, version_id
                 OFFSET $2)",
            member.as_uuid(),
            limit(keep)?,
        )
        .execute(&mut *transaction)
        .await;
        port(dropped)?;
        port(transaction.commit().await)
    }
}

fn recent_version(row: Row) -> Result<RecentVersion, AppError> {
    let invalid = |what: &str| AppError::Unexpected(format!("version {} has an invalid {what}", row.id));
    Ok(RecentVersion {
        id: VersionId::new(row.id),
        catalog_number: CatalogNumber::new(row.catalog_number.into()).map_err(|_| invalid("catalog number"))?,
        kind: VersionKind::parse(&row.kind).ok_or_else(|| invalid("kind"))?,
        language: row
            .language
            .map(|tag| Language::parse(&tag))
            .transpose()
            .map_err(|_| invalid("language"))?,
        key: row
            .musical_key
            .map(|key| MusicalKey::parse(&key))
            .transpose()
            .map_err(|_| invalid("key"))?,
        work: MusicWorkId::new(row.music_work_id),
        title: WorkTitle::parse(&row.title).map_err(|_| invalid("title"))?,
    })
}

impl RecentVersionRepository for PgRecentVersionRepository {
    fn opened_by(&self, member: MemberId, count: usize) -> PortFuture<'_, Vec<RecentVersion>> {
        Box::pin(self.list(member, count))
    }

    fn record(&self, member: MemberId, version: VersionId, at: SystemTime, keep: usize) -> PortFuture<'_, ()> {
        Box::pin(self.upsert(member, version, at, keep))
    }
}

#[cfg(test)]
mod tests;
