use application::error::{AppError, PortFuture};
use application::search::SearchRepository;
use domain::search::{
    FilterOptions, LyricsHit, PersonHit, ResultType, SearchHit, SearchKey, SearchQuery, SearchText, ThemeHit,
    VersionHit,
};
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

    /// Rank 0 is the exact catalog number, rank 1 the whole title, which is the first line of the document,
    /// rank 2 a part of the title or the subtitle, rank 3 the start of a catalog number, rank 4 the name of a person whom
    /// the work or a version credits, rank 5 a theme or a book, which an empty line separates from the title in the
    /// document, and rank 6 the lyrics, which the document holds single-spaced.
    /// Without a text, every work has rank 1. The index alone decides on a text of one token, so its content is not compared.
    async fn find(
        &self,
        query: &SearchQuery,
        after: Option<SearchKey>,
        count: usize,
    ) -> Result<Vec<SearchHit>, AppError> {
        let filters = query.filters();
        let rows = sqlx::query_as!(
            Row,
            r#"
            WITH found AS (
                SELECT music_work_id, version_id,
                    CASE
                        WHEN version_id IS NOT NULL THEN CASE WHEN content = $1 THEN 0 ELSE 3 END
                        WHEN lower(split_part(content, E'\n', 1)) = lower($1) THEN 1
                        WHEN strpos(lower(split_part(content, E'\n\n', 1)), lower($1)) > 0 THEN 2
                        ELSE 5
                    END AS rank
                FROM search_document
                WHERE search_tokens(content) @@ search_query($1) AND ($15 OR strpos(lower(content), lower($1)) > 0)
                UNION ALL
                SELECT coalesce(c.music_work_id, v.music_work_id), c.version_id, 4
                FROM person p
                JOIN credit c ON c.person_id = p.id
                LEFT JOIN version v ON v.id = c.version_id
                WHERE search_tokens(p.name) @@ search_query($1) AND strpos(lower(p.name), lower($1)) > 0
                UNION ALL
                SELECT music_work_id, version_id, 6
                FROM search_document
                WHERE search_tokens(lyrics) @@ search_query($1)
                    AND ($15 OR strpos(lower(lyrics), lower(single_spaced($1))) > 0)
                UNION ALL
                SELECT id, NULL, 1 FROM music_work WHERE $1 IS NULL
            ), allowed AS MATERIALIZED (
                SELECT id, music_work_id
                FROM version v
                WHERE (cardinality($8::text[]) = 0 OR musical_key = ANY($8))
                    AND (cardinality($9::text[]) = 0 OR time_signature = ANY($9))
                    AND (cardinality($10::text[]) = 0 OR language = ANY($10))
                    AND (cardinality($11::text[]) = 0 OR EXISTS (
                        SELECT 1 FROM score_file s WHERE s.version_id = v.id AND s.score_type = ANY($11)
                    ))
                    AND ($12::integer IS NULL OR bpm >= $12)
                    AND ($13::integer IS NULL OR bpm <= $13)
            ), matched AS MATERIALIZED (
                SELECT * FROM found
                WHERE ($6::boolean IS NULL OR (rank = 6) = $6)
                    AND (cardinality($14::text[]) = 0 OR music_work_id IN (
                        SELECT mt.music_work_id
                        FROM music_work_theme mt
                        JOIN theme t ON t.id = mt.theme_id
                        WHERE lower(t.name) IN (SELECT lower(name) FROM unnest($14) AS name)
                    ))
                    AND (NOT $7::boolean OR CASE
                        WHEN version_id IS NULL THEN music_work_id IN (SELECT music_work_id FROM allowed)
                        ELSE version_id IN (SELECT id FROM allowed)
                    END)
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
                AND (NOT $7 OR v.id IN (SELECT id FROM allowed))
            LEFT JOIN LATERAL (
                SELECT CASE WHEN first > 1 THEN '…' ELSE '' END || substr(lyrics, first, past - first)
                    || CASE WHEN past <= length(lyrics) THEN '…' ELSE '' END AS content
                FROM search_document,
                    LATERAL (SELECT single_spaced($1) AS phrase) AS spaced,
                    LATERAL (SELECT strpos(lower(lyrics), lower(phrase)) AS place) AS found,
                    LATERAL (SELECT greatest(place - $5::integer, 1) AS first, place + length(phrase) + $5 AS past) AS part
                WHERE version_id = v.id AND v.id IN (SELECT version_id FROM matched WHERE rank = 6)
            ) AS excerpt ON true
            ORDER BY page.rank, w.id, (v.catalog_number::text = $1) DESC, v.catalog_number
            "#,
            query.text().map(SearchText::as_str),
            after.map(|key| i32::from(key.rank)),
            after.map(|key| key.work.as_uuid()),
            limit(count)?,
            EXCERPT_MARGIN_CHARS,
            query.only().map(|only| only == ResultType::Lyrics),
            filters.narrows_versions(),
            &filters.keys,
            &filters.time_signatures,
            &filters.languages,
            &filters.score_types,
            filters.min_bpm.map(i32::from),
            filters.max_bpm.map(i32::from),
            &filters.themes,
            query.text().is_some_and(is_one_token),
        )
        .fetch_all(&self.pool);
        hits(&port(rows.await)?)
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
        let mut transaction = port(self.pool.begin().await)?;
        // The one plan that PostgreSQL would keep for every text reads all lyrics when few match.
        port(
            sqlx::query("SET LOCAL plan_cache_mode = force_custom_plan")
                .execute(&mut *transaction)
                .await,
        )?;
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
        .fetch_all(&mut *transaction)
        .await;
        let rows = port(rows)?;
        port(transaction.commit().await)?;
        let lyrics = rows.into_iter().map(|row| LyricsHit {
            version: VersionId::new(row.version_id),
            title: row.title,
            catalog_number: row.catalog_number.unsigned_abs(),
            language: row.language,
            excerpt: row.excerpt,
        });
        Ok(lyrics.collect())
    }

    // shortcut: reads every version once each time; keep the values in a table when the load test misses its target.
    async fn used_values(&self) -> Result<FilterOptions, AppError> {
        let row = sqlx::query!(
            r#"
            WITH used AS MATERIALIZED (
                SELECT musical_key, time_signature, language, min(bpm) AS slowest, max(bpm) AS fastest
                FROM version
                GROUP BY musical_key, time_signature, language
            )
            SELECT
                ARRAY(
                    SELECT musical_key FROM used WHERE musical_key IS NOT NULL
                    GROUP BY musical_key ORDER BY musical_key COLLATE "C"
                ) AS "keys!",
                ARRAY(
                    SELECT time_signature FROM used WHERE time_signature IS NOT NULL
                    GROUP BY time_signature
                    ORDER BY split_part(time_signature, '/', 2)::integer, split_part(time_signature, '/', 1)::integer
                ) AS "time_signatures!",
                ARRAY(
                    SELECT language FROM used WHERE language IS NOT NULL
                    GROUP BY language ORDER BY language COLLATE "C"
                ) AS "languages!",
                ARRAY(SELECT score_type FROM score_file GROUP BY score_type ORDER BY score_type) AS "score_types!",
                ARRAY(
                    SELECT name FROM theme t
                    WHERE EXISTS (SELECT 1 FROM music_work_theme mt WHERE mt.theme_id = t.id)
                    ORDER BY lower(name)
                ) AS "themes!",
                (SELECT min(slowest)::integer FROM used) AS min_bpm,
                (SELECT max(fastest)::integer FROM used) AS max_bpm
            "#,
        )
        .fetch_one(&self.pool)
        .await;
        let row = port(row)?;
        let beats = |bpm: Option<i32>| bpm.and_then(|bpm| u16::try_from(bpm).ok());
        Ok(FilterOptions {
            keys: row.keys,
            time_signatures: row.time_signatures,
            languages: row.languages,
            score_types: row.score_types,
            themes: row.themes,
            bpm: beats(row.min_bpm).zip(beats(row.max_bpm)),
        })
    }
}

/// Whether `search_tokens` makes one token of the whole text, so each document with the token contains the text.
fn is_one_token(text: &SearchText) -> bool {
    let is_cjk = |character| matches!(character, '㐀'..='鿿' | '豈'..='\u{faff}');
    let text = text.as_str();
    text.chars().all(|character| character.is_ascii_alphanumeric())
        || (text.chars().count() <= 2 && text.chars().all(is_cjk))
}

fn hits(rows: &[Row]) -> Result<Vec<SearchHit>, AppError> {
    rows.chunk_by(|one, next| one.music_work_id == next.music_work_id)
        .map(hit)
        .collect()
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
        query: &'a SearchQuery,
        after: Option<SearchKey>,
        count: usize,
    ) -> PortFuture<'a, Vec<SearchHit>> {
        Box::pin(self.find(query, after, count))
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

    fn filter_options(&self) -> PortFuture<'_, FilterOptions> {
        Box::pin(self.used_values())
    }
}

#[cfg(test)]
mod tests;
