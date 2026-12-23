use application::error::{AppError, PortFuture};
use application::library::link::WorkLinkRepository;
use domain::audit::AuditEvent;
use domain::library::{
    MusicWorkSummary, RelatedPair, RelatedWork, ScriptureBook, ScripturePassage, ScriptureReference, Theme, ThemeName,
};
use domain::shared::{MusicWorkId, ScriptureReferenceId, ThemeId};
use sqlx::{PgConnection, PgPool, Postgres, Transaction};
use uuid::Uuid;

use super::version::work_exists;
use super::{Row, summary};
use crate::audit;
use crate::postgres::port;

pub struct PgWorkLinkRepository {
    pool: PgPool,
}

pub(crate) struct ThemeRow {
    pub id: Uuid,
    pub name: String,
}

struct ReferenceRow {
    id: Uuid,
    book: String,
    start_chapter: i16,
    start_verse: Option<i16>,
    end_chapter: i16,
    end_verse: Option<i16>,
}

struct RelatedRow {
    id: Uuid,
    title: String,
    subtitle: Option<String>,
}

impl PgWorkLinkRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// A transaction that changes the links of the work. Fails with `AppError::NotFound` when no work has the ID.
    async fn begin(&self, work: MusicWorkId) -> Result<Transaction<'static, Postgres>, AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        require(&mut transaction, work).await?;
        Ok(transaction)
    }

    async fn all_themes(&self) -> Result<Vec<Theme>, AppError> {
        let rows = sqlx::query_as!(ThemeRow, "SELECT id, name FROM theme ORDER BY lower(name)")
            .fetch_all(&self.pool)
            .await;
        port(rows)?.into_iter().map(theme).collect()
    }

    async fn works(
        &self,
        theme: &ThemeName,
        after: Option<MusicWorkId>,
        count: usize,
    ) -> Result<Vec<MusicWorkSummary>, AppError> {
        let count = i64::try_from(count).map_err(|error| AppError::Unexpected(error.to_string()))?;
        let rows = sqlx::query_as!(
            Row,
            r#"
            SELECT w.id, w.title, w.revision,
                (SELECT count(*) FROM version v WHERE v.music_work_id = w.id) AS "version_count!"
            FROM music_work_theme mt
            JOIN theme t ON t.id = mt.theme_id
            JOIN music_work w ON w.id = mt.music_work_id
            WHERE lower(t.name) = lower($1)
                AND w.id > coalesce($2, '00000000-0000-0000-0000-000000000000'::uuid)
            ORDER BY w.id
            LIMIT $3
            "#,
            theme.as_str(),
            after.map(MusicWorkId::as_uuid),
            count,
        )
        .fetch_all(&self.pool)
        .await;
        port(rows)?.iter().map(summary).collect()
    }

    async fn work_themes(&self, work: MusicWorkId) -> Result<Vec<Theme>, AppError> {
        let mut connection = port(self.pool.acquire().await)?;
        require(&mut connection, work).await?;
        let rows = sqlx::query_as!(
            ThemeRow,
            "SELECT t.id, t.name FROM music_work_theme mt JOIN theme t ON t.id = mt.theme_id
             WHERE mt.music_work_id = $1
             ORDER BY lower(t.name)",
            work.as_uuid(),
        )
        .fetch_all(&mut *connection)
        .await;
        port(rows)?.into_iter().map(theme).collect()
    }

    async fn insert_theme(&self, work: MusicWorkId, name: &ThemeName, event: AuditEvent) -> Result<Theme, AppError> {
        let mut transaction = self.begin(work).await?;
        // The update changes nothing. It makes the statement return the theme that has the name.
        let row = sqlx::query_as!(
            ThemeRow,
            "INSERT INTO theme (name) VALUES ($1)
             ON CONFLICT (lower(name)) DO UPDATE SET name = theme.name
             RETURNING id, name",
            name.as_str(),
        )
        .fetch_one(&mut *transaction)
        .await;
        let row = port(row)?;
        let added = sqlx::query!(
            "INSERT INTO music_work_theme (music_work_id, theme_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
            work.as_uuid(),
            row.id,
        )
        .execute(&mut *transaction)
        .await;
        if port(added)?.rows_affected() > 0 {
            record(&mut transaction, event, work, ("theme", &row.name)).await?;
        }
        port(transaction.commit().await)?;
        theme(row)
    }

    async fn delete_theme(&self, work: MusicWorkId, theme: ThemeId, event: AuditEvent) -> Result<(), AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        let removed = sqlx::query_scalar!(
            "DELETE FROM music_work_theme mt USING theme t
             WHERE mt.music_work_id = $1 AND mt.theme_id = $2 AND t.id = mt.theme_id
             RETURNING t.name",
            work.as_uuid(),
            theme.as_uuid(),
        )
        .fetch_optional(&mut *transaction)
        .await;
        if let Some(name) = port(removed)? {
            record(&mut transaction, event, work, ("theme", &name)).await?;
        }
        port(transaction.commit().await)
    }

    async fn work_references(&self, work: MusicWorkId) -> Result<Vec<ScriptureReference>, AppError> {
        let mut connection = port(self.pool.acquire().await)?;
        require(&mut connection, work).await?;
        let rows = sqlx::query_as!(
            ReferenceRow,
            "SELECT r.id, r.book, r.start_chapter, r.start_verse, r.end_chapter, r.end_verse
             FROM scripture_reference r JOIN scripture_book b ON b.code = r.book
             WHERE r.music_work_id = $1
             ORDER BY b.position, r.start_chapter, coalesce(r.start_verse, 0), r.end_chapter, coalesce(r.end_verse, 0)",
            work.as_uuid(),
        )
        .fetch_all(&mut *connection)
        .await;
        port(rows)?.iter().map(reference).collect()
    }

    async fn insert_reference(
        &self,
        work: MusicWorkId,
        passage: ScripturePassage,
        event: AuditEvent,
    ) -> Result<ScriptureReference, AppError> {
        let mut transaction = self.begin(work).await?;
        let (start, end) = (passage.start(), passage.end());
        // The update changes nothing. It makes the statement return the reference that has the passage. `xmax` is 0 in a
        // row that the statement inserted.
        let row = sqlx::query!(
            r#"INSERT INTO scripture_reference
                 (music_work_id, book, start_chapter, start_verse, end_chapter, end_verse)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (music_work_id, book, start_chapter, start_verse, end_chapter, end_verse)
                 DO UPDATE SET book = scripture_reference.book
             RETURNING id, xmax = 0 AS "is_new!""#,
            work.as_uuid(),
            passage.book().code(),
            i16::from(start.chapter),
            start.verse.map(i16::from),
            i16::from(end.chapter),
            end.verse.map(i16::from),
        )
        .fetch_one(&mut *transaction)
        .await;
        let row = port(row)?;
        if row.is_new {
            record(
                &mut transaction,
                event,
                work,
                ("scripture_reference", &written(passage)),
            )
            .await?;
        }
        port(transaction.commit().await)?;
        Ok(ScriptureReference {
            id: ScriptureReferenceId::new(row.id),
            passage,
        })
    }

    async fn delete_reference(
        &self,
        work: MusicWorkId,
        id: ScriptureReferenceId,
        event: AuditEvent,
    ) -> Result<(), AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        let removed = sqlx::query_as!(
            ReferenceRow,
            "DELETE FROM scripture_reference WHERE music_work_id = $1 AND id = $2
             RETURNING id, book, start_chapter, start_verse, end_chapter, end_verse",
            work.as_uuid(),
            id.as_uuid(),
        )
        .fetch_optional(&mut *transaction)
        .await;
        if let Some(row) = port(removed)? {
            let detail = written(reference(&row)?.passage);
            record(&mut transaction, event, work, ("scripture_reference", &detail)).await?;
        }
        port(transaction.commit().await)
    }

    async fn related(&self, work: MusicWorkId) -> Result<Vec<RelatedWork>, AppError> {
        let mut connection = port(self.pool.acquire().await)?;
        require(&mut connection, work).await?;
        let rows = sqlx::query_as!(
            RelatedRow,
            "SELECT id, title, subtitle FROM music_work
             WHERE id IN (
                 SELECT higher_id FROM related_work WHERE lower_id = $1
                 UNION ALL
                 SELECT lower_id FROM related_work WHERE higher_id = $1)
             ORDER BY id",
            work.as_uuid(),
        )
        .fetch_all(&mut *connection)
        .await;
        Ok(port(rows)?.into_iter().map(related_work).collect())
    }

    async fn insert_relation(&self, pair: RelatedPair, event: AuditEvent) -> Result<Option<RelatedWork>, AppError> {
        let mut transaction = self.begin(pair.work()).await?;
        let (work, other) = (pair.work().as_uuid(), pair.other().as_uuid());
        let row = sqlx::query_as!(
            RelatedRow,
            "SELECT id, title, subtitle FROM music_work WHERE id = $1",
            other
        )
        .fetch_optional(&mut *transaction)
        .await;
        let Some(row) = port(row)? else {
            return Ok(None);
        };
        let added = sqlx::query!(
            "INSERT INTO related_work (lower_id, higher_id) VALUES (least($1::uuid, $2::uuid), greatest($1, $2))
             ON CONFLICT DO NOTHING",
            work,
            other,
        )
        .execute(&mut *transaction)
        .await;
        if port(added)?.rows_affected() > 0 {
            record(
                &mut transaction,
                event,
                pair.work(),
                ("related_work", &other.to_string()),
            )
            .await?;
        }
        port(transaction.commit().await)?;
        Ok(Some(related_work(row)))
    }

    async fn delete_relation(&self, work: MusicWorkId, other: MusicWorkId, event: AuditEvent) -> Result<(), AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        let removed = sqlx::query!(
            "DELETE FROM related_work WHERE lower_id = least($1::uuid, $2::uuid) AND higher_id = greatest($1, $2)",
            work.as_uuid(),
            other.as_uuid(),
        )
        .execute(&mut *transaction)
        .await;
        if port(removed)?.rows_affected() > 0 {
            let detail = other.as_uuid().to_string();
            record(&mut transaction, event, work, ("related_work", &detail)).await?;
        }
        port(transaction.commit().await)
    }
}

async fn require(connection: &mut PgConnection, work: MusicWorkId) -> Result<(), AppError> {
    work_exists(connection, work)
        .await?
        .then_some(())
        .ok_or(AppError::NotFound)
}

async fn record(
    transaction: &mut Transaction<'_, Postgres>,
    event: AuditEvent,
    work: MusicWorkId,
    detail: (&str, &str),
) -> Result<(), AppError> {
    port(audit::insert_with_detail(&mut **transaction, event, work.as_uuid(), detail).await)
}

pub(crate) fn theme(row: ThemeRow) -> Result<Theme, AppError> {
    let ThemeRow { id, name } = row;
    Ok(Theme {
        id: ThemeId::new(id),
        name: ThemeName::parse(&name).map_err(|_| AppError::Unexpected(format!("theme {id} has an invalid name")))?,
    })
}

fn reference(row: &ReferenceRow) -> Result<ScriptureReference, AppError> {
    let start = (i64::from(row.start_chapter), row.start_verse.map(i64::from));
    let end = (Some(i64::from(row.end_chapter)), row.end_verse.map(i64::from));
    ScriptureBook::parse(&row.book)
        .and_then(|book| ScripturePassage::new(book, start, end).ok())
        .map(|passage| ScriptureReference {
            id: ScriptureReferenceId::new(row.id),
            passage,
        })
        .ok_or_else(|| AppError::Unexpected(format!("scripture reference {} is invalid", row.id)))
}

fn related_work(row: RelatedRow) -> RelatedWork {
    RelatedWork {
        id: MusicWorkId::new(row.id),
        title: row.title,
        subtitle: row.subtitle,
    }
}

/// The passage in the activity log, such as `EPH 2:8-2:9` or `PSA 23-23`.
fn written(passage: ScripturePassage) -> String {
    let point = |chapter: u8, verse: Option<u8>| {
        verse.map_or_else(|| chapter.to_string(), |verse| format!("{chapter}:{verse}"))
    };
    let (start, end) = (passage.start(), passage.end());
    format!(
        "{} {}-{}",
        passage.book().code(),
        point(start.chapter, start.verse),
        point(end.chapter, end.verse)
    )
}

impl WorkLinkRepository for PgWorkLinkRepository {
    fn themes(&self) -> PortFuture<'_, Vec<Theme>> {
        Box::pin(self.all_themes())
    }

    fn works_with_theme<'a>(
        &'a self,
        theme: &'a ThemeName,
        after: Option<MusicWorkId>,
        count: usize,
    ) -> PortFuture<'a, Vec<MusicWorkSummary>> {
        Box::pin(self.works(theme, after, count))
    }

    fn themes_of(&self, work: MusicWorkId) -> PortFuture<'_, Vec<Theme>> {
        Box::pin(self.work_themes(work))
    }

    fn add_theme<'a>(&'a self, work: MusicWorkId, name: &'a ThemeName, event: AuditEvent) -> PortFuture<'a, Theme> {
        Box::pin(self.insert_theme(work, name, event))
    }

    fn remove_theme(&self, work: MusicWorkId, theme: ThemeId, event: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(self.delete_theme(work, theme, event))
    }

    fn references_of(&self, work: MusicWorkId) -> PortFuture<'_, Vec<ScriptureReference>> {
        Box::pin(self.work_references(work))
    }

    fn add_reference(
        &self,
        work: MusicWorkId,
        passage: ScripturePassage,
        event: AuditEvent,
    ) -> PortFuture<'_, ScriptureReference> {
        Box::pin(self.insert_reference(work, passage, event))
    }

    fn remove_reference(
        &self,
        work: MusicWorkId,
        reference: ScriptureReferenceId,
        event: AuditEvent,
    ) -> PortFuture<'_, ()> {
        Box::pin(self.delete_reference(work, reference, event))
    }

    fn related_to(&self, work: MusicWorkId) -> PortFuture<'_, Vec<RelatedWork>> {
        Box::pin(self.related(work))
    }

    fn relate(&self, pair: RelatedPair, event: AuditEvent) -> PortFuture<'_, Option<RelatedWork>> {
        Box::pin(self.insert_relation(pair, event))
    }

    fn unrelate(&self, work: MusicWorkId, other: MusicWorkId, event: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(self.delete_relation(work, other, event))
    }
}

#[cfg(test)]
mod tests;
