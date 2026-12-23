use application::error::{AppError, PortFuture};
use application::search::SearchRepository;
use domain::search::{LyricsHit, PersonHit, SearchHit, SearchKey, SearchText, ThemeHit, VersionHit};
use domain::shared::{MusicWorkId, PersonId, ThemeId, VersionId};
use sqlx::PgPool;
use uuid::Uuid;

use crate::postgres::{limit, port};

/// How many characters of the lyrics an excerpt shows on each side of the text.
const EXCERPT_MARGIN_CHARS: i32 = 30;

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
    lyrics_excerpt: Option<String>,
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

    /// Rank 0 is the exact catalog number, rank 1 the title or the subtitle, rank 2 the start of a catalog number,
    /// rank 3 the name of a person whom the work or a version credits, rank 4 a theme or a book, which an empty line
    /// separates from the title in the document, and rank 5 the lyrics, which the document holds single-spaced.
    async fn find(
        &self,
        text: &SearchText,
        after: Option<SearchKey>,
        count: usize,
    ) -> Result<Vec<SearchHit>, AppError> {
        let rows = sqlx::query_as!(
            Row,
            r#"
            WITH matched AS MATERIALIZED (
                SELECT music_work_id, version_id,
                    CASE
                        WHEN version_id IS NOT NULL THEN CASE WHEN content = $1 THEN 0 ELSE 2 END
                        WHEN strpos(lower(split_part(content, E'\n\n', 1)), lower($1)) > 0 THEN 1
                        ELSE 4
                    END AS rank
                FROM search_document
                WHERE search_tokens(content) @@ search_query($1) AND strpos(lower(content), lower($1)) > 0
                UNION ALL
                SELECT coalesce(c.music_work_id, v.music_work_id), c.version_id, 3
                FROM person p
                JOIN credit c ON c.person_id = p.id
                LEFT JOIN version v ON v.id = c.version_id
                WHERE search_tokens(p.name) @@ search_query($1) AND strpos(lower(p.name), lower($1)) > 0
                UNION ALL
                SELECT music_work_id, version_id, 5
                FROM search_document
                WHERE search_tokens(lyrics) @@ search_query($1) AND strpos(lower(lyrics), lower(single_spaced($1))) > 0
            ), hit AS (
                SELECT music_work_id, bool_or(version_id IS NULL) AS has_work, min(rank) AS rank
                FROM matched
                GROUP BY music_work_id
            ), page AS (
                SELECT * FROM hit
                WHERE $2::integer IS NULL OR (rank, music_work_id) > ($2, $3::uuid)
                ORDER BY rank, music_work_id
                LIMIT $4
            )
            SELECT page.rank AS "rank!", w.id AS music_work_id, w.title, w.subtitle, v.id AS "version_id?",
                v.catalog_number AS "catalog_number?", v.kind AS "kind?", v.language, v.musical_key,
                excerpt.content AS lyrics_excerpt
            FROM page
            JOIN music_work w ON w.id = page.music_work_id
            LEFT JOIN version v ON v.music_work_id = w.id
                AND (page.has_work OR v.id IN (SELECT version_id FROM matched))
            LEFT JOIN LATERAL (
                SELECT CASE WHEN first > 1 THEN '…' ELSE '' END || substr(lyrics, first, past - first)
                    || CASE WHEN past <= length(lyrics) THEN '…' ELSE '' END AS content
                FROM search_document,
                    LATERAL (SELECT single_spaced($1) AS phrase) AS spaced,
                    LATERAL (SELECT strpos(lower(lyrics), lower(phrase)) AS place) AS found,
                    LATERAL (SELECT greatest(place - $5::integer, 1) AS first, place + length(phrase) + $5 AS past) AS part
                WHERE version_id = v.id AND v.id IN (SELECT version_id FROM matched WHERE rank = 5)
            ) AS excerpt ON true
            ORDER BY page.rank, w.id, (v.catalog_number::text = $1) DESC, v.catalog_number
            "#,
            text.as_str(),
            after.map(|key| i32::from(key.rank)),
            after.map(|key| key.work.as_uuid()),
            limit(count)?,
            EXCERPT_MARGIN_CHARS,
        )
        .fetch_all(&self.pool)
        .await;
        port(rows)?
            .chunk_by(|one, next| one.music_work_id == next.music_work_id)
            .map(hit)
            .collect()
    }

    async fn matching_themes(&self, text: &SearchText, count: usize) -> Result<Vec<ThemeHit>, AppError> {
        let rows = sqlx::query_as!(
            ThemeRow,
            "SELECT id, name FROM theme t
             WHERE search_tokens(name) @@ search_query($1) AND strpos(lower(name), lower($1)) > 0
                 AND EXISTS (SELECT 1 FROM music_work_theme mt WHERE mt.theme_id = t.id)
             ORDER BY lower(name)
             LIMIT $2",
            text.as_str(),
            limit(count)?,
        )
        .fetch_all(&self.pool)
        .await;
        let theme = |ThemeRow { id, name }| ThemeHit {
            id: ThemeId::new(id),
            name,
        };
        Ok(port(rows)?.into_iter().map(theme).collect())
    }

    async fn find_people(&self, text: &SearchText, count: usize) -> Result<Vec<PersonHit>, AppError> {
        let rows = sqlx::query!(
            "SELECT id, name FROM person
             WHERE search_tokens(name) @@ search_query($1) AND strpos(lower(name), lower($1)) > 0
             ORDER BY lower(name) <> lower($1), name, id
             LIMIT $2",
            text.as_str(),
            limit(count)?,
        )
        .fetch_all(&self.pool)
        .await;
        let people = port(rows)?.into_iter().map(|row| PersonHit {
            id: PersonId::new(row.id),
            name: row.name,
        });
        Ok(people.collect())
    }

    async fn matching_lyrics(&self, text: &SearchText, count: usize) -> Result<Vec<LyricsHit>, AppError> {
        let rows = sqlx::query!(
            r#"
            WITH hit AS (
                SELECT d.version_id, d.music_work_id, d.lyrics, v.catalog_number, v.language
                FROM search_document d
                JOIN version v ON v.id = d.version_id
                WHERE search_tokens(d.lyrics) @@ search_query($1)
                    AND strpos(lower(d.lyrics), lower(single_spaced($1))) > 0
                ORDER BY d.music_work_id, v.catalog_number
                LIMIT $2
            )
            SELECT hit.version_id AS "version_id!", w.title, hit.catalog_number, hit.language,
                CASE WHEN first > 1 THEN '…' ELSE '' END || substr(lyrics, first, past - first)
                    || CASE WHEN past <= length(lyrics) THEN '…' ELSE '' END AS "excerpt!"
            FROM hit
            JOIN music_work w ON w.id = hit.music_work_id,
                LATERAL (SELECT single_spaced($1) AS phrase) AS spaced,
                LATERAL (SELECT strpos(lower(lyrics), lower(phrase)) AS place) AS found,
                LATERAL (SELECT greatest(place - $3::integer, 1) AS first, place + length(phrase) + $3 AS past) AS part
            ORDER BY hit.music_work_id, hit.catalog_number
            "#,
            text.as_str(),
            limit(count)?,
            EXCERPT_MARGIN_CHARS,
        )
        .fetch_all(&self.pool)
        .await;
        let lyrics = port(rows)?.into_iter().map(|row| LyricsHit {
            version: VersionId::new(row.version_id),
            title: row.title,
            catalog_number: row.catalog_number.unsigned_abs(),
            language: row.language,
            excerpt: row.excerpt,
        });
        Ok(lyrics.collect())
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
        lyrics_excerpt: row.lyrics_excerpt.clone(),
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

    fn people<'a>(&'a self, text: &'a SearchText, count: usize) -> PortFuture<'a, Vec<PersonHit>> {
        Box::pin(self.find_people(text, count))
    }

    fn lyrics<'a>(&'a self, text: &'a SearchText, count: usize) -> PortFuture<'a, Vec<LyricsHit>> {
        Box::pin(self.matching_lyrics(text, count))
    }
}

#[cfg(test)]
mod tests;
