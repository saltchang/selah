use std::time::{Duration, SystemTime};

use application::error::{AppError, PortFuture};
use application::idempotency::IdempotencyKey;
use application::library::MusicWorkRepository;
use domain::audit::AuditEvent;
use domain::library::{MusicWork, MusicWorkSummary, Prose, Revision, Subtitle, WorkDetails, WorkTitle, Year};
use domain::shared::MusicWorkId;
use sqlx::{PgExecutor, PgPool};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::audit;
use crate::postgres::to_app_error;
use crate::search;

pub mod file_store;
pub mod score_file;
pub mod version;

const IDEMPOTENCY_KEY_LIFETIME: Duration = Duration::from_hours(24);
/// The advisory lock that orders the transactions that pick a catalog number, so two never pick the same one.
const CATALOG_NUMBER_LOCK: i64 = 1;

pub struct PgMusicWorkRepository {
    pool: PgPool,
}

struct Row {
    id: Uuid,
    title: String,
    version_count: i64,
    revision: i32,
}

struct DetailRow {
    id: Uuid,
    title: String,
    version_count: i64,
    revision: i32,
    subtitle: Option<String>,
    year: Option<i32>,
    background: Option<String>,
    interpretation: Option<String>,
}

impl PgMusicWorkRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn fetch(&self, after: Option<MusicWorkId>, count: usize) -> Result<Vec<MusicWorkSummary>, AppError> {
        let count = i64::try_from(count).map_err(|error| AppError::Unexpected(error.to_string()))?;
        let rows = sqlx::query_as!(
            Row,
            r#"
            SELECT w.id, w.title, w.revision,
                (SELECT count(*) FROM version v WHERE v.music_work_id = w.id) AS "version_count!"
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
        rows.iter().map(summary).collect()
    }

    async fn insert(
        &self,
        title: &WorkTitle,
        key: Option<&IdempotencyKey>,
        event: AuditEvent,
    ) -> Result<MusicWorkSummary, AppError> {
        let member = event.member.map(domain::shared::MemberId::as_uuid);
        let since = event
            .occurred_at
            .checked_sub(IDEMPOTENCY_KEY_LIFETIME)
            .unwrap_or(SystemTime::UNIX_EPOCH);
        let since = OffsetDateTime::from(since);
        if let Some(existing) = self.created_with(member, key, since).await? {
            return Ok(one(&self.pool, existing).await?.summary);
        }
        let mut transaction = self.pool.begin().await.map_err(|error| to_app_error(&error))?;
        let id = insert_work(&mut transaction, title, event)
            .await
            .map_err(|error| to_app_error(&error))?;
        let Some(key) = key else {
            return Ok(commit_with(transaction, id).await?.summary);
        };
        let claimed = sqlx::query_scalar!(
            "INSERT INTO idempotency_key (member_id, key, music_work_id, created_at) VALUES ($1, $2, $3, $4)
             ON CONFLICT (member_id, key) DO UPDATE
                 SET music_work_id = EXCLUDED.music_work_id, created_at = EXCLUDED.created_at
                 WHERE idempotency_key.created_at <= $5
             RETURNING music_work_id",
            member,
            key.as_str(),
            id,
            OffsetDateTime::from(event.occurred_at),
            since,
        )
        .fetch_optional(&mut *transaction)
        .await
        .map_err(|error| to_app_error(&error))?;
        if claimed.is_some() {
            return Ok(commit_with(transaction, id).await?.summary);
        }
        // A request with the same key committed while this one waited, so this one changes nothing.
        transaction.rollback().await.map_err(|error| to_app_error(&error))?;
        let existing = self.created_with(member, Some(key), since).await?;
        let existing = existing.ok_or_else(|| AppError::Unexpected("the idempotency key vanished".to_owned()))?;
        Ok(one(&self.pool, existing).await?.summary)
    }

    async fn created_with(
        &self,
        member: Option<Uuid>,
        key: Option<&IdempotencyKey>,
        since: OffsetDateTime,
    ) -> Result<Option<Uuid>, AppError> {
        let Some(key) = key else { return Ok(None) };
        sqlx::query_scalar!(
            "SELECT music_work_id FROM idempotency_key WHERE member_id = $1 AND key = $2 AND created_at > $3",
            member,
            key.as_str(),
            since,
        )
        .fetch_optional(&self.pool)
        .await
        .map_err(|error| to_app_error(&error))
    }

    async fn save(
        &self,
        id: MusicWorkId,
        revision: Revision,
        title: &WorkTitle,
        details: &WorkDetails,
        event: AuditEvent,
    ) -> Result<MusicWork, AppError> {
        let revision = i32::try_from(revision.0).map_err(|_| AppError::PreconditionFailed)?;
        let mut transaction = self.pool.begin().await.map_err(|error| to_app_error(&error))?;
        let updated = sqlx::query_scalar!(
            "UPDATE music_work
             SET title = $3, subtitle = $4, year = $5, background = $6, interpretation = $7, revision = revision + 1
             WHERE id = $1 AND revision = $2
             RETURNING id",
            id.as_uuid(),
            revision,
            title.as_str(),
            details.subtitle.as_ref().map(Subtitle::as_str),
            details.year.map(|year| i32::from(year.get())),
            details.background.as_ref().map(Prose::as_str),
            details.interpretation.as_ref().map(Prose::as_str),
        )
        .fetch_optional(&mut *transaction)
        .await
        .map_err(|error| to_app_error(&error))?;
        let Some(updated) = updated else {
            return Err(why_not_updated(&mut *transaction, id).await);
        };
        search::index(&mut *transaction, &[updated])
            .await
            .map_err(|error| to_app_error(&error))?;
        audit::insert(&mut *transaction, event, Some(updated))
            .await
            .map_err(|error| to_app_error(&error))?;
        commit_with(transaction, updated).await
    }
}

/// Commits the transaction and returns the work with the ID as the transaction left it.
async fn commit_with(mut transaction: sqlx::Transaction<'_, sqlx::Postgres>, id: Uuid) -> Result<MusicWork, AppError> {
    let work = one(&mut *transaction, id).await?;
    transaction.commit().await.map_err(|error| to_app_error(&error))?;
    Ok(work)
}

async fn why_not_updated(executor: impl PgExecutor<'_>, id: MusicWorkId) -> AppError {
    let exists = sqlx::query_scalar!(
        r#"SELECT EXISTS (SELECT 1 FROM music_work WHERE id = $1) AS "exists!""#,
        id.as_uuid()
    )
    .fetch_one(executor)
    .await;
    match exists {
        Ok(true) => AppError::PreconditionFailed,
        Ok(false) => AppError::NotFound,
        Err(error) => to_app_error(&error),
    }
}

/// The work with the ID. Fails with `AppError::NotFound` when no work has the ID.
async fn one(executor: impl PgExecutor<'_>, id: Uuid) -> Result<MusicWork, AppError> {
    let row = sqlx::query_as!(
        DetailRow,
        r#"
        SELECT w.id, w.title, w.revision, w.subtitle, w.year, w.background, w.interpretation,
            (SELECT count(*) FROM version v WHERE v.music_work_id = w.id) AS "version_count!"
        FROM music_work w
        WHERE w.id = $1
        "#,
        id,
    )
    .fetch_optional(executor)
    .await
    .map_err(|error| to_app_error(&error))?;
    detailed(row.ok_or(AppError::NotFound)?)
}

/// Inserts the work, its first version and the event's record, and returns the work's ID.
async fn insert_work(
    transaction: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    title: &WorkTitle,
    event: AuditEvent,
) -> Result<Uuid, sqlx::Error> {
    let id = sqlx::query_scalar!(
        "INSERT INTO music_work (title) VALUES ($1) RETURNING id",
        title.as_str()
    )
    .fetch_one(&mut **transaction)
    .await?;
    sqlx::query!("SELECT pg_advisory_xact_lock($1)", CATALOG_NUMBER_LOCK)
        .execute(&mut **transaction)
        .await?;
    // The largest number plus 1. An editor may have used the largest `integer`, so then the next lower free number.
    let version = sqlx::query_scalar!(
        "INSERT INTO version (music_work_id, catalog_number)
         SELECT $1, coalesce(
             (SELECT v.catalog_number + 1 FROM version v
              WHERE v.catalog_number < 2147483647
                  AND NOT EXISTS (SELECT 1 FROM version n WHERE n.catalog_number = v.catalog_number + 1)
              ORDER BY v.catalog_number DESC
              LIMIT 1),
             1)
         RETURNING id",
        id,
    )
    .fetch_one(&mut **transaction)
    .await?;
    search::index(&mut **transaction, &[id, version]).await?;
    audit::insert(&mut **transaction, event, Some(id)).await?;
    Ok(id)
}

fn summary(row: &Row) -> Result<MusicWorkSummary, AppError> {
    let id = row.id;
    let invalid = |what: &str| AppError::Unexpected(format!("music work {id} has an invalid {what}"));
    Ok(MusicWorkSummary {
        id: MusicWorkId::new(id),
        title: WorkTitle::parse(&row.title).map_err(|_| invalid("title"))?,
        version_count: u32::try_from(row.version_count).map_err(|_| invalid("version count"))?,
        revision: Revision(u32::try_from(row.revision).map_err(|_| invalid("revision"))?),
    })
}

fn detailed(row: DetailRow) -> Result<MusicWork, AppError> {
    let id = row.id;
    let invalid = |what: &str| AppError::Unexpected(format!("music work {id} has an invalid {what}"));
    let details = WorkDetails {
        subtitle: row
            .subtitle
            .map(|text| Subtitle::parse(&text))
            .transpose()
            .map_err(|_| invalid("subtitle"))?,
        year: row
            .year
            .map(|year| Year::new(i64::from(year)))
            .transpose()
            .map_err(|_| invalid("year"))?,
        background: row
            .background
            .map(|text| Prose::parse(&text))
            .transpose()
            .map_err(|_| invalid("background"))?,
        interpretation: row
            .interpretation
            .map(|text| Prose::parse(&text))
            .transpose()
            .map_err(|_| invalid("interpretation"))?,
    };
    let summary = summary(&Row {
        id,
        title: row.title,
        version_count: row.version_count,
        revision: row.revision,
    })?;
    Ok(MusicWork { summary, details })
}

impl MusicWorkRepository for PgMusicWorkRepository {
    fn list(&self, after: Option<MusicWorkId>, count: usize) -> PortFuture<'_, Vec<MusicWorkSummary>> {
        Box::pin(self.fetch(after, count))
    }

    fn find(&self, id: MusicWorkId) -> PortFuture<'_, MusicWork> {
        Box::pin(one(&self.pool, id.as_uuid()))
    }

    fn create<'a>(
        &'a self,
        title: &'a WorkTitle,
        key: Option<&'a IdempotencyKey>,
        event: AuditEvent,
    ) -> PortFuture<'a, MusicWorkSummary> {
        Box::pin(self.insert(title, key, event))
    }

    fn update<'a>(
        &'a self,
        id: MusicWorkId,
        revision: Revision,
        title: &'a WorkTitle,
        details: &'a WorkDetails,
        event: AuditEvent,
    ) -> PortFuture<'a, MusicWork> {
        Box::pin(self.save(id, revision, title, details, event))
    }
}

#[cfg(test)]
mod tests;
