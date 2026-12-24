use application::error::{AppError, PortFuture};
use application::idempotency::IdempotentRequest;
use application::library::version::VersionRepository;
use domain::audit::AuditEvent;
use domain::library::{
    Bpm, CatalogNumber, Language, LibraryError, LyricSection, Lyrics, MusicalKey, Prose, Revision, ScoreFile,
    SectionKind, SectionLabel, TimeSignature, Version, VersionChange, VersionDetails, VersionKind,
};
use domain::shared::{MusicWorkId, VersionId};
use serde::{Deserialize, Serialize};
use sqlx::types::Json;
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use super::score_file::{self, score_file};
use super::{created_before, lock_versions};
use crate::audit;
use crate::idempotency::{self, Created};
use crate::postgres::{port, to_app_error};

const UNIQUE_VIOLATION: &str = "23505";

pub struct PgVersionRepository {
    pool: PgPool,
}

struct Row {
    id: Uuid,
    music_work_id: Uuid,
    catalog_number: i32,
    kind: String,
    language: Option<String>,
    musical_key: Option<String>,
    time_signature: Option<String>,
    bpm: Option<i32>,
    copyright: Option<String>,
    lyrics: Json<Vec<SectionRow>>,
    revision: i32,
}

/// A section as the `lyrics` column holds it.
#[derive(Deserialize, Serialize)]
struct SectionRow {
    kind: String,
    label: String,
    text: String,
}

impl From<&LyricSection> for SectionRow {
    fn from(section: &LyricSection) -> Self {
        Self {
            kind: section.kind.as_str().to_owned(),
            label: section.label.as_str().to_owned(),
            text: section.text.as_str().to_owned(),
        }
    }
}

impl TryFrom<SectionRow> for LyricSection {
    type Error = LibraryError;

    fn try_from(row: SectionRow) -> Result<Self, LibraryError> {
        Ok(Self {
            kind: SectionKind::parse(&row.kind)?,
            label: SectionLabel::parse(&row.label)?,
            text: Prose::parse(&row.text)?,
        })
    }
}

impl PgVersionRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn all(&self, work: MusicWorkId) -> Result<Vec<Version>, AppError> {
        let mut connection = self.pool.acquire().await.map_err(|error| to_app_error(&error))?;
        let rows = select(&mut connection, None, Some(work.as_uuid())).await?;
        if rows.is_empty() && !work_exists(&mut connection, work).await? {
            return Err(AppError::NotFound);
        }
        Ok(rows)
    }

    async fn one(&self, id: VersionId) -> Result<Version, AppError> {
        let mut connection = self.pool.acquire().await.map_err(|error| to_app_error(&error))?;
        only(&mut connection, id).await
    }

    async fn create_in(
        &self,
        work: MusicWorkId,
        change: &VersionChange,
        request: Option<&IdempotentRequest>,
        event: AuditEvent,
    ) -> Result<Version, AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        lock_versions(&mut transaction).await?;
        if let Some(existing) = created_before(&mut transaction, request, event).await? {
            // A key without a version created a music work.
            let id = existing.version.ok_or(AppError::IdempotencyKeyReused)?;
            return only(&mut transaction, VersionId::new(id)).await;
        }
        if !work_exists(&mut transaction, work).await? {
            return Err(AppError::NotFound);
        }
        let id = insert(&mut transaction, work.as_uuid(), change).await?;
        port(audit::insert(&mut *transaction, event, Some(id)).await)?;
        if let Some(request) = request {
            let created = Created {
                work: work.as_uuid(),
                version: Some(id),
            };
            idempotency::remember(&mut transaction, request, event, created).await?;
        }
        let version = only(&mut transaction, VersionId::new(id)).await?;
        port(transaction.commit().await)?;
        Ok(version)
    }

    async fn remove(&self, id: VersionId, event: AuditEvent) -> Result<(), AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        lock_versions(&mut transaction).await?;
        let deleted = sqlx::query_scalar!(
            "DELETE FROM version v
             WHERE v.id = $1
                 AND EXISTS (SELECT 1 FROM version o WHERE o.music_work_id = v.music_work_id AND o.id <> v.id)
             RETURNING v.catalog_number",
            id.as_uuid(),
        )
        .fetch_optional(&mut *transaction)
        .await;
        let Some(number) = port(deleted)? else {
            // Fails with `AppError::NotFound` when the version does not exist.
            only(&mut transaction, id).await?;
            return Err(AppError::Conflict);
        };
        let number = number.to_string();
        port(audit::insert_with_detail(&mut *transaction, event, id.as_uuid(), ("catalog_number", &number)).await)?;
        port(transaction.commit().await)
    }

    async fn save(
        &self,
        id: VersionId,
        revision: Revision,
        details: &VersionDetails,
        event: AuditEvent,
    ) -> Result<Version, AppError> {
        let revision = i32::try_from(revision.0).map_err(|_| AppError::PreconditionFailed)?;
        let mut transaction = self.pool.begin().await.map_err(|error| to_app_error(&error))?;
        // A work created meanwhile picks a free number, which may be the new number of this version.
        lock_versions(&mut transaction).await?;
        let updated = sqlx::query!(
            "UPDATE version
             SET catalog_number = $3, kind = $4, language = $5, musical_key = $6, time_signature = $7, bpm = $8,
                 copyright = $9, lyrics = $10, revision = revision + 1
             WHERE id = $1 AND revision = $2",
            id.as_uuid(),
            revision,
            number(details)?,
            details.kind.as_str(),
            details.language.as_ref().map(Language::as_str),
            details.key.as_ref().map(MusicalKey::as_str),
            details.time_signature.map(|signature| signature.to_string()),
            details.bpm.map(|bpm| i32::from(bpm.get())),
            details.copyright.as_ref().map(Prose::as_str),
            sections(details) as _,
        )
        .execute(&mut *transaction)
        .await
        .map_err(|error| number_error(&error))?;
        // Fails with `AppError::NotFound` when the version does not exist, whatever the revision.
        let version = only(&mut transaction, id).await?;
        if updated.rows_affected() == 0 {
            return Err(AppError::PreconditionFailed);
        }
        audit::insert(&mut *transaction, event, Some(id.as_uuid()))
            .await
            .map_err(|error| to_app_error(&error))?;
        transaction.commit().await.map_err(|error| to_app_error(&error))?;
        Ok(version)
    }
}

/// Inserts a version of the work and returns its ID. The caller holds the lock of `lock_versions`.
pub(super) async fn insert(
    connection: &mut PgConnection,
    work: Uuid,
    change: &VersionChange,
) -> Result<Uuid, AppError> {
    let catalog_number = match change.catalog_number {
        Some(number) => number,
        None => next_number(connection).await?,
    };
    let details = &change.clone().apply(VersionDetails::empty(catalog_number));
    sqlx::query_scalar!(
        "INSERT INTO version
             (music_work_id, catalog_number, kind, language, musical_key, time_signature, bpm, copyright, lyrics)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id",
        work,
        number(details)?,
        details.kind.as_str(),
        details.language.as_ref().map(Language::as_str),
        details.key.as_ref().map(MusicalKey::as_str),
        details.time_signature.map(|signature| signature.to_string()),
        details.bpm.map(|bpm| i32::from(bpm.get())),
        details.copyright.as_ref().map(Prose::as_str),
        sections(details) as _,
    )
    .fetch_one(connection)
    .await
    .map_err(|error| number_error(&error))
}

/// The largest number plus 1. An editor may have used the largest `integer`, so then the next lower free number.
async fn next_number(connection: &mut PgConnection) -> Result<CatalogNumber, AppError> {
    let number = sqlx::query_scalar!(
        r#"SELECT coalesce(
             (SELECT v.catalog_number + 1 FROM version v
              WHERE v.catalog_number < 2147483647
                  AND NOT EXISTS (SELECT 1 FROM version n WHERE n.catalog_number = v.catalog_number + 1)
              ORDER BY v.catalog_number DESC
              LIMIT 1),
             1) AS "number!""#
    )
    .fetch_one(connection)
    .await;
    CatalogNumber::new(port(number)?.into()).map_err(|error| AppError::Unexpected(format!("{error:?}")))
}

fn number(details: &VersionDetails) -> Result<i32, AppError> {
    i32::try_from(details.catalog_number.get()).map_err(|error| AppError::Unexpected(error.to_string()))
}

fn sections(details: &VersionDetails) -> Json<Vec<SectionRow>> {
    Json(details.lyrics.sections().iter().map(SectionRow::from).collect())
}

pub(super) async fn work_exists(connection: &mut PgConnection, work: MusicWorkId) -> Result<bool, AppError> {
    sqlx::query_scalar!(
        r#"SELECT EXISTS (SELECT 1 FROM music_work WHERE id = $1) AS "exists!""#,
        work.as_uuid()
    )
    .fetch_one(connection)
    .await
    .map_err(|error| to_app_error(&error))
}

/// A change to a catalog number that another version has is `AppError::CatalogNumberTaken`.
fn number_error(error: &sqlx::Error) -> AppError {
    let code = error.as_database_error().and_then(sqlx::error::DatabaseError::code);
    if code.as_deref() == Some(UNIQUE_VIOLATION) {
        return AppError::CatalogNumberTaken;
    }
    to_app_error(error)
}

async fn only(connection: &mut PgConnection, id: VersionId) -> Result<Version, AppError> {
    let versions = select(connection, Some(id.as_uuid()), None).await?;
    versions.into_iter().next().ok_or(AppError::NotFound)
}

/// The version with the ID, or each version of the work, in catalog number order.
async fn select(connection: &mut PgConnection, id: Option<Uuid>, work: Option<Uuid>) -> Result<Vec<Version>, AppError> {
    let rows = sqlx::query_as!(
        Row,
        r#"SELECT id, music_work_id, catalog_number, kind, language, musical_key, time_signature, bpm, copyright,
             lyrics AS "lyrics: Json<Vec<SectionRow>>", revision
         FROM version
         WHERE id = $1 OR music_work_id = $2
         ORDER BY catalog_number"#,
        id,
        work,
    )
    .fetch_all(&mut *connection)
    .await
    .map_err(|error| to_app_error(&error))?;
    let ids: Vec<Uuid> = rows.iter().map(|row| row.id).collect();
    let files = sqlx::query_as!(
        score_file::Row,
        "SELECT f.id, f.version_id, f.score_type, f.format, f.sha256, s.size
         FROM score_file f JOIN stored_file s ON s.sha256 = f.sha256
         WHERE f.version_id = ANY($1)
         ORDER BY f.score_type, f.format",
        &ids,
    )
    .fetch_all(&mut *connection)
    .await
    .map_err(|error| to_app_error(&error))?;
    let files: Vec<ScoreFile> = files.iter().map(score_file).collect::<Result<_, _>>()?;
    rows.into_iter().map(|row| version(row, &files)).collect()
}

/// The version of the row with those of the files that belong to it.
fn version(row: Row, files: &[ScoreFile]) -> Result<Version, AppError> {
    let id = VersionId::new(row.id);
    let invalid = |what: &str| AppError::Unexpected(format!("version {} has an invalid {what}", row.id));
    let details = VersionDetails {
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
        time_signature: row
            .time_signature
            .map(|signature| TimeSignature::parse(&signature))
            .transpose()
            .map_err(|_| invalid("time signature"))?,
        bpm: row
            .bpm
            .map(|bpm| Bpm::new(bpm.into()))
            .transpose()
            .map_err(|_| invalid("bpm"))?,
        copyright: row
            .copyright
            .map(|text| Prose::parse(&text))
            .transpose()
            .map_err(|_| invalid("copyright"))?,
        lyrics: row
            .lyrics
            .0
            .into_iter()
            .map(LyricSection::try_from)
            .collect::<Result<_, _>>()
            .and_then(Lyrics::new)
            .map_err(|_| invalid("section of its lyrics"))?,
    };
    Ok(Version {
        id,
        work: MusicWorkId::new(row.music_work_id),
        revision: Revision(u32::try_from(row.revision).map_err(|_| invalid("revision"))?),
        details,
        score_files: files.iter().filter(|file| file.version == id).cloned().collect(),
    })
}

impl VersionRepository for PgVersionRepository {
    fn of_work(&self, work: MusicWorkId) -> PortFuture<'_, Vec<Version>> {
        Box::pin(self.all(work))
    }

    fn find(&self, id: VersionId) -> PortFuture<'_, Version> {
        Box::pin(self.one(id))
    }

    fn create<'a>(
        &'a self,
        work: MusicWorkId,
        version: &'a VersionChange,
        request: Option<&'a IdempotentRequest>,
        event: AuditEvent,
    ) -> PortFuture<'a, Version> {
        Box::pin(self.create_in(work, version, request, event))
    }

    fn delete(&self, id: VersionId, event: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(self.remove(id, event))
    }

    fn update<'a>(
        &'a self,
        id: VersionId,
        revision: Revision,
        details: &'a VersionDetails,
        event: AuditEvent,
    ) -> PortFuture<'a, Version> {
        Box::pin(self.save(id, revision, details, event))
    }
}

#[cfg(test)]
mod tests;
