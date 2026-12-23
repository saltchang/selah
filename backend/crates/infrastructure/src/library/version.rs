use application::error::{AppError, PortFuture};
use application::library::version::VersionRepository;
use domain::audit::AuditEvent;
use domain::library::{
    Bpm, CatalogNumber, Language, LibraryError, LyricSection, Lyrics, MusicalKey, Prose, Revision, ScoreFile,
    SectionKind, SectionLabel, TimeSignature, Version, VersionDetails, VersionKind,
};
use domain::shared::{MusicWorkId, VersionId};
use serde::{Deserialize, Serialize};
use sqlx::types::Json;
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use super::CATALOG_NUMBER_LOCK;
use super::score_file::{self, score_file};
use crate::audit;
use crate::postgres::to_app_error;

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
        sqlx::query!("SELECT pg_advisory_xact_lock($1)", CATALOG_NUMBER_LOCK)
            .execute(&mut *transaction)
            .await
            .map_err(|error| to_app_error(&error))?;
        let sections: Vec<SectionRow> = details.lyrics.sections().iter().map(SectionRow::from).collect();
        let updated = sqlx::query!(
            "UPDATE version
             SET catalog_number = $3, kind = $4, language = $5, musical_key = $6, time_signature = $7, bpm = $8,
                 copyright = $9, lyrics = $10, revision = revision + 1
             WHERE id = $1 AND revision = $2",
            id.as_uuid(),
            revision,
            i32::try_from(details.catalog_number.get()).map_err(|error| AppError::Unexpected(error.to_string()))?,
            details.kind.as_str(),
            details.language.as_ref().map(Language::as_str),
            details.key.as_ref().map(MusicalKey::as_str),
            details.time_signature.map(|signature| signature.to_string()),
            details.bpm.map(|bpm| i32::from(bpm.get())),
            details.copyright.as_ref().map(Prose::as_str),
            Json(sections) as _,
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

pub(super) async fn work_exists(connection: &mut PgConnection, work: MusicWorkId) -> Result<bool, AppError> {
    sqlx::query_scalar!(
        r#"SELECT EXISTS (SELECT 1 FROM music_work WHERE id = $1) AS "exists!""#,
        work.as_uuid()
    )
    .fetch_one(connection)
    .await
    .map_err(|error| to_app_error(&error))
}

/// An update to a catalog number that another version has is `AppError::CatalogNumberTaken`.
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
