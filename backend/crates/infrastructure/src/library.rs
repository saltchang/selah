use application::error::{AppError, PortFuture};
use application::idempotency::IdempotentRequest;
use application::library::MusicWorkRepository;
use domain::audit::AuditEvent;
use domain::library::{
    MusicWork, MusicWorkSummary, NewMusicWork, Prose, Revision, Subtitle, WorkDetails, WorkTitle, Year,
};
use domain::shared::MusicWorkId;
use sqlx::{PgConnection, PgExecutor, PgPool};
use uuid::Uuid;

use crate::audit;
use crate::idempotency::{self, Created};
use crate::postgres::{limit, port, to_app_error};

pub mod file_store;
pub mod link;
pub mod person;
pub mod recent;
pub mod score_file;
pub mod version;

/// The advisory lock of `lock_versions`.
const VERSIONS_LOCK: i64 = 1;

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
            limit(count)?,
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|error| to_app_error(&error))?;
        rows.iter().map(summary).collect()
    }

    async fn insert(
        &self,
        new: &NewMusicWork,
        request: Option<&IdempotentRequest>,
        event: AuditEvent,
    ) -> Result<MusicWorkSummary, AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        lock_versions(&mut transaction).await?;
        if let Some(existing) = created_before(&mut transaction, request, event).await? {
            return Ok(one(&mut *transaction, existing.work).await?.summary);
        }
        let work = insert_work(&mut transaction, new).await?;
        version::insert(&mut transaction, work, &new.version).await?;
        port(audit::insert(&mut *transaction, event, Some(work)).await)?;
        if let Some(request) = request {
            let created = Created { work, version: None };
            idempotency::remember(&mut transaction, request, event, created).await?;
        }
        Ok(commit_with(transaction, work).await?.summary)
    }

    async fn remove(&self, id: MusicWorkId, event: AuditEvent) -> Result<(), AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        lock_versions(&mut transaction).await?;
        let title = sqlx::query_scalar!("DELETE FROM music_work WHERE id = $1 RETURNING title", id.as_uuid())
            .fetch_optional(&mut *transaction)
            .await;
        let title = port(title)?.ok_or(AppError::NotFound)?;
        port(audit::insert_with_detail(&mut *transaction, event, id.as_uuid(), ("title", &title)).await)?;
        port(transaction.commit().await)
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

/// Waits for the other transactions that create or delete works and versions or change a catalog number, and holds the
/// lock until the transaction ends. Two of them never pick one catalog number, store one idempotency key, or together
/// delete every version of a work.
async fn lock_versions(connection: &mut PgConnection) -> Result<(), AppError> {
    let locked = sqlx::query!("SELECT pg_advisory_xact_lock($1)", VERSIONS_LOCK)
        .execute(connection)
        .await;
    port(locked).map(|_| ())
}

/// What the event's member created before with the same request, when the request has a key.
async fn created_before(
    connection: &mut PgConnection,
    request: Option<&IdempotentRequest>,
    event: AuditEvent,
) -> Result<Option<Created>, AppError> {
    match request {
        Some(request) => idempotency::created_with(connection, request, event).await,
        None => Ok(None),
    }
}

async fn insert_work(connection: &mut PgConnection, new: &NewMusicWork) -> Result<Uuid, AppError> {
    let id = sqlx::query_scalar!(
        "INSERT INTO music_work (title, subtitle, year, background, interpretation) VALUES ($1, $2, $3, $4, $5)
         RETURNING id",
        new.title.as_str(),
        new.details.subtitle.as_ref().map(Subtitle::as_str),
        new.details.year.map(|year| i32::from(year.get())),
        new.details.background.as_ref().map(Prose::as_str),
        new.details.interpretation.as_ref().map(Prose::as_str),
    )
    .fetch_one(connection)
    .await;
    port(id)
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
        work: &'a NewMusicWork,
        request: Option<&'a IdempotentRequest>,
        event: AuditEvent,
    ) -> PortFuture<'a, MusicWorkSummary> {
        Box::pin(self.insert(work, request, event))
    }

    fn delete(&self, id: MusicWorkId, event: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(self.remove(id, event))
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
