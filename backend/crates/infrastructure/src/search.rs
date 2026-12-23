use application::error::{AppError, PortFuture};
use application::search::SearchRepository;
use domain::search::{SearchHit, SearchKey, SearchText, ThemeHit, VersionHit};
use domain::shared::{MusicWorkId, ThemeId, VersionId};
use sqlx::PgPool;
use uuid::Uuid;

use crate::postgres::port;

pub struct PgSearchRepository {
    pool: PgPool,
}

/// A hit with one of its versions, or without one.
struct Row {
    rank: i32,
    music_work_id: Uuid,
    title: String,
    subtitle: Option<String>,
    version_id: Option<Uuid>,
    catalog_number: Option<i32>,
    kind: Option<String>,
    language: Option<String>,
    musical_key: Option<String>,
}

struct ThemeRow {
    id: Uuid,
    name: String,
}

impl PgSearchRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// Rank 0 is the exact catalog number, rank 1 the title or the subtitle, rank 2 the start of a catalog number, and
    /// rank 3 a theme or a book, which an empty line separates from the title in the document.
    async fn find(
        &self,
        text: &SearchText,
        after: Option<SearchKey>,
        count: usize,
    ) -> Result<Vec<SearchHit>, AppError> {
        let count = i64::try_from(count).map_err(|error| AppError::Unexpected(error.to_string()))?;
        let rows = sqlx::query_as!(
            Row,
            r#"
            WITH matched AS MATERIALIZED (
                SELECT music_work_id, version_id, version_id IS NULL AS is_work, content = $1 AS is_exact,
                    strpos(lower(split_part(content, E'\n\n', 1)), lower($1)) > 0 AS in_title
                FROM search_document
                WHERE search_tokens(content) @@ search_query($1) AND strpos(lower(content), lower($1)) > 0
            ), hit AS (
                SELECT music_work_id, bool_or(is_work) AS has_work,
                    min(CASE WHEN is_work AND in_title THEN 1 WHEN is_work THEN 3 WHEN is_exact THEN 0 ELSE 2 END)
                        AS rank
                FROM matched
                GROUP BY music_work_id
            ), page AS (
                SELECT * FROM hit
                WHERE $2::integer IS NULL OR (rank, music_work_id) > ($2, $3::uuid)
                ORDER BY rank, music_work_id
                LIMIT $4
            )
            SELECT page.rank AS "rank!", w.id AS music_work_id, w.title, w.subtitle, v.id AS "version_id?",
                v.catalog_number AS "catalog_number?", v.kind AS "kind?", v.language, v.musical_key
            FROM page
            JOIN music_work w ON w.id = page.music_work_id
            LEFT JOIN version v ON v.music_work_id = w.id
                AND (page.has_work OR v.id IN (SELECT version_id FROM matched))
            ORDER BY page.rank, w.id, (v.catalog_number::text = $1) DESC, v.catalog_number
            "#,
            text.as_str(),
            after.map(|key| i32::from(key.rank)),
            after.map(|key| key.work.as_uuid()),
            count,
        )
        .fetch_all(&self.pool)
        .await;
        port(rows)?
            .chunk_by(|one, next| one.music_work_id == next.music_work_id)
            .map(hit)
            .collect()
    }

    async fn matching_themes(&self, text: &SearchText, count: usize) -> Result<Vec<ThemeHit>, AppError> {
        let count = i64::try_from(count).map_err(|error| AppError::Unexpected(error.to_string()))?;
        let rows = sqlx::query_as!(
            ThemeRow,
            "SELECT id, name FROM theme t
             WHERE search_tokens(name) @@ search_query($1) AND strpos(lower(name), lower($1)) > 0
                 AND EXISTS (SELECT 1 FROM music_work_theme mt WHERE mt.theme_id = t.id)
             ORDER BY lower(name)
             LIMIT $2",
            text.as_str(),
            count,
        )
        .fetch_all(&self.pool)
        .await;
        let theme = |ThemeRow { id, name }| ThemeHit {
            id: ThemeId::new(id),
            name,
        };
        Ok(port(rows)?.into_iter().map(theme).collect())
    }
}

/// The hit of the rows of one music work.
fn hit(rows: &[Row]) -> Result<SearchHit, AppError> {
    let work = &rows[0];
    let rank = u8::try_from(work.rank).map_err(|error| AppError::Unexpected(error.to_string()))?;
    Ok(SearchHit {
        key: SearchKey {
            rank,
            work: MusicWorkId::new(work.music_work_id),
        },
        title: work.title.clone(),
        subtitle: work.subtitle.clone(),
        versions: rows.iter().filter_map(version).collect(),
    })
}

fn version(row: &Row) -> Option<VersionHit> {
    Some(VersionHit {
        id: VersionId::new(row.version_id?),
        catalog_number: row.catalog_number?.unsigned_abs(),
        kind: row.kind.clone()?,
        language: row.language.clone(),
        key: row.musical_key.clone(),
    })
}

impl SearchRepository for PgSearchRepository {
    fn search<'a>(
        &'a self,
        text: &'a SearchText,
        after: Option<SearchKey>,
        count: usize,
    ) -> PortFuture<'a, Vec<SearchHit>> {
        Box::pin(self.find(text, after, count))
    }

    fn themes<'a>(&'a self, text: &'a SearchText, count: usize) -> PortFuture<'a, Vec<ThemeHit>> {
        Box::pin(self.matching_themes(text, count))
    }
}

#[cfg(test)]
mod tests;
