use std::time::SystemTime;

use application::error::{AppError, PortFuture};
use application::library::score_file::{ScoreFileRepository, ScoreFileStore, Upload};
use domain::audit::AuditEvent;
use domain::library::{ContentHash, ScoreFile, ScoreFormat, ScoreType, VersionSummary};
use domain::shared::{MusicWorkId, ScoreFileId, VersionId};
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::audit;
use crate::postgres::to_app_error;

const FOREIGN_KEY_VIOLATION: &str = "23503";
/// The most files one sweep deletes, so one transaction never holds many row locks.
const SWEEP_BATCH: i64 = 100;

pub struct PgScoreFileRepository {
    pool: PgPool,
}

struct Row {
    id: Uuid,
    version_id: Uuid,
    score_type: String,
    format: String,
    sha256: Vec<u8>,
    size: i64,
}

struct VersionRow {
    id: Uuid,
    catalog_number: i32,
    file_id: Option<Uuid>,
    score_type: Option<String>,
    format: Option<String>,
    sha256: Option<Vec<u8>>,
    size: Option<i64>,
}

impl PgScoreFileRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn insert(
        &self,
        upload: Upload<'_>,
        store: &dyn ScoreFileStore,
        event: AuditEvent,
    ) -> Result<ScoreFile, AppError> {
        let file = upload.file;
        let size = i64::try_from(file.size).map_err(|_| AppError::TooLarge)?;
        let mut transaction = self.pool.begin().await.map_err(|error| to_app_error(&error))?;
        // The row lock keeps a sweep from deleting the file between `keep` and the commit.
        sqlx::query!(
            "INSERT INTO stored_file (sha256, size) VALUES ($1, $2)
             ON CONFLICT (sha256) DO UPDATE SET unused_since = NULL",
            file.hash.0.as_slice(),
            size,
        )
        .execute(&mut *transaction)
        .await
        .map_err(|error| to_app_error(&error))?;
        let row = sqlx::query_as!(
            Row,
            r#"INSERT INTO score_file (version_id, score_type, format, sha256, uploaded_at) VALUES ($1, $2, $3, $4, $5)
               ON CONFLICT (version_id, score_type, format)
                   DO UPDATE SET sha256 = EXCLUDED.sha256, uploaded_at = EXCLUDED.uploaded_at
               RETURNING id, version_id, score_type, format, sha256, $6::bigint AS "size!""#,
            upload.version.as_uuid(),
            upload.score_type.as_str(),
            upload.format.as_str(),
            file.hash.0.as_slice(),
            OffsetDateTime::from(event.occurred_at),
            size,
        )
        .fetch_one(&mut *transaction)
        .await
        .map_err(|error| version_error(&error))?;
        audit::insert(&mut *transaction, event, Some(row.id))
            .await
            .map_err(|error| to_app_error(&error))?;
        // Last before the commit, so that a failed insert leaves no file in the store that no row names.
        // shortcut: a commit that fails, or a request dropped, after `keep` leaves a file that no row names; sweep the
        // files with no row once that happens.
        store.keep(file).await?;
        transaction.commit().await.map_err(|error| to_app_error(&error))?;
        score_file(&row)
    }

    async fn one(&self, id: ScoreFileId) -> Result<ScoreFile, AppError> {
        let row = sqlx::query_as!(
            Row,
            "SELECT f.id, f.version_id, f.score_type, f.format, f.sha256, s.size
             FROM score_file f JOIN stored_file s ON s.sha256 = f.sha256
             WHERE f.id = $1",
            id.as_uuid(),
        )
        .fetch_optional(&self.pool)
        .await
        .map_err(|error| to_app_error(&error))?;
        score_file(&row.ok_or(AppError::NotFound)?)
    }

    async fn of_work(&self, work: MusicWorkId) -> Result<Vec<VersionSummary>, AppError> {
        let rows = sqlx::query_as!(
            VersionRow,
            r#"SELECT v.id, v.catalog_number, f.id AS "file_id?", f.score_type AS "score_type?",
                   f.format AS "format?", f.sha256 AS "sha256?", s.size AS "size?"
               FROM version v
               LEFT JOIN score_file f ON f.version_id = v.id
               LEFT JOIN stored_file s ON s.sha256 = f.sha256
               WHERE v.music_work_id = $1
               ORDER BY v.catalog_number, f.score_type, f.format"#,
            work.as_uuid(),
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|error| to_app_error(&error))?;
        if rows.is_empty() && !self.work_exists(work).await? {
            return Err(AppError::NotFound);
        }
        rows.iter().try_fold(Vec::new(), add_version_row)
    }

    async fn work_exists(&self, work: MusicWorkId) -> Result<bool, AppError> {
        sqlx::query_scalar!(
            r#"SELECT EXISTS (SELECT 1 FROM music_work WHERE id = $1) AS "exists!""#,
            work.as_uuid()
        )
        .fetch_one(&self.pool)
        .await
        .map_err(|error| to_app_error(&error))
    }

    async fn delete_unused(
        &self,
        now: SystemTime,
        unused_before: SystemTime,
        store: &dyn ScoreFileStore,
    ) -> Result<usize, AppError> {
        // A mark can be wrong: the marking update rechecks a row that an upload committed with its old snapshot.
        // shortcut: a file replaced within the hour after a wrong mark is kept up to 1 hour less than 24 hours; record
        // the time a file was last used once that matters.
        sqlx::query!(
            "UPDATE stored_file s SET unused_since = NULL
             WHERE unused_since IS NOT NULL AND EXISTS (SELECT 1 FROM score_file f WHERE f.sha256 = s.sha256)"
        )
        .execute(&self.pool)
        .await
        .map_err(|error| to_app_error(&error))?;
        sqlx::query!(
            "UPDATE stored_file s SET unused_since = $1
             WHERE unused_since IS NULL AND NOT EXISTS (SELECT 1 FROM score_file f WHERE f.sha256 = s.sha256)",
            OffsetDateTime::from(now),
        )
        .execute(&self.pool)
        .await
        .map_err(|error| to_app_error(&error))?;
        let mut transaction = self.pool.begin().await.map_err(|error| to_app_error(&error))?;
        // SKIP LOCKED: an upload that uses the hash again holds its row, and another server's sweep takes other rows.
        let hashes = sqlx::query_scalar!(
            "SELECT sha256 FROM stored_file s
             WHERE unused_since <= $1 AND NOT EXISTS (SELECT 1 FROM score_file f WHERE f.sha256 = s.sha256)
             ORDER BY unused_since LIMIT $2
             FOR UPDATE SKIP LOCKED",
            OffsetDateTime::from(unused_before),
            SWEEP_BATCH,
        )
        .fetch_all(&mut *transaction)
        .await
        .map_err(|error| to_app_error(&error))?;
        for hash in &hashes {
            store.remove(content_hash(hash)?).await?;
        }
        sqlx::query!("DELETE FROM stored_file WHERE sha256 = ANY($1)", &hashes)
            .execute(&mut *transaction)
            .await
            .map_err(|error| to_app_error(&error))?;
        transaction.commit().await.map_err(|error| to_app_error(&error))?;
        Ok(hashes.len())
    }

    async fn hashes(&self) -> Result<Vec<ContentHash>, AppError> {
        let rows = sqlx::query_scalar!("SELECT sha256 FROM stored_file ORDER BY sha256")
            .fetch_all(&self.pool)
            .await
            .map_err(|error| to_app_error(&error))?;
        rows.iter().map(|hash| content_hash(hash)).collect()
    }
}

/// An insert whose version does not exist is `AppError::NotFound`.
fn version_error(error: &sqlx::Error) -> AppError {
    let code = error.as_database_error().and_then(sqlx::error::DatabaseError::code);
    if code.as_deref() == Some(FOREIGN_KEY_VIOLATION) {
        return AppError::NotFound;
    }
    to_app_error(error)
}

fn content_hash(bytes: &[u8]) -> Result<ContentHash, AppError> {
    bytes
        .try_into()
        .map(ContentHash)
        .map_err(|_| AppError::Unexpected("a stored file has a hash that is not 32 bytes".to_owned()))
}

fn score_file(row: &Row) -> Result<ScoreFile, AppError> {
    let invalid = |what: &str| AppError::Unexpected(format!("score file {} has an invalid {what}", row.id));
    Ok(ScoreFile {
        id: ScoreFileId::new(row.id),
        version: VersionId::new(row.version_id),
        score_type: ScoreType::parse(&row.score_type).ok_or_else(|| invalid("score type"))?,
        format: ScoreFormat::parse(&row.format).ok_or_else(|| invalid("format"))?,
        hash: content_hash(&row.sha256)?,
        size: u64::try_from(row.size).map_err(|_| invalid("size"))?,
    })
}

/// Adds the row's version, or its score file to the version before, which the rows' order puts last.
fn add_version_row(mut versions: Vec<VersionSummary>, row: &VersionRow) -> Result<Vec<VersionSummary>, AppError> {
    let file = match (&row.file_id, &row.score_type, &row.format, &row.sha256, row.size) {
        (Some(id), Some(score_type), Some(format), Some(sha256), Some(size)) => Some(score_file(&Row {
            id: *id,
            version_id: row.id,
            score_type: score_type.clone(),
            format: format.clone(),
            sha256: sha256.clone(),
            size,
        })?),
        _ => None,
    };
    if versions.last().is_none_or(|last| last.id.as_uuid() != row.id) {
        let catalog_number = u32::try_from(row.catalog_number)
            .map_err(|_| AppError::Unexpected(format!("version {} has an invalid catalog number", row.id)))?;
        versions.push(VersionSummary {
            id: VersionId::new(row.id),
            catalog_number,
            score_files: Vec::new(),
        });
    }
    if let (Some(file), Some(version)) = (file, versions.last_mut()) {
        version.score_files.push(file);
    }
    Ok(versions)
}

impl ScoreFileRepository for PgScoreFileRepository {
    fn attach<'a>(
        &'a self,
        upload: Upload<'a>,
        store: &'a dyn ScoreFileStore,
        event: AuditEvent,
    ) -> PortFuture<'a, ScoreFile> {
        Box::pin(self.insert(upload, store, event))
    }

    fn find(&self, id: ScoreFileId) -> PortFuture<'_, ScoreFile> {
        Box::pin(self.one(id))
    }

    fn versions(&self, work: MusicWorkId) -> PortFuture<'_, Vec<VersionSummary>> {
        Box::pin(self.of_work(work))
    }

    fn sweep<'a>(
        &'a self,
        now: SystemTime,
        unused_before: SystemTime,
        store: &'a dyn ScoreFileStore,
    ) -> PortFuture<'a, usize> {
        Box::pin(self.delete_unused(now, unused_before, store))
    }

    fn stored(&self) -> PortFuture<'_, Vec<ContentHash>> {
        Box::pin(self.hashes())
    }
}

#[cfg(test)]
mod tests;
