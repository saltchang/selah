use std::sync::Arc;

use application::search::{Suggestions, WorkSuggestion};
use axum::Json;
use axum::extract::{Query, State};
use domain::search::{FilterOptions, LyricsHit, PersonHit, SearchHit, SearchKey, SearchText, ThemeHit, VersionHit};
use domain::shared::MusicWorkId;
use serde::Serialize;
use uuid::Uuid;

use crate::AppState;
use crate::filter::search_query;
use crate::link::ThemeItem;
use crate::person::PersonItem;
use crate::problem::Problem;
use crate::request::{keyed_page_request, only_text};

#[derive(Serialize)]
pub struct SearchPage {
    themes: Vec<ThemeItem>,
    people: Vec<PersonItem>,
    items: Vec<SearchItem>,
    next_cursor: Option<String>,
}

#[derive(Serialize)]
pub struct SearchItem {
    music_work: MusicWorkHitItem,
    versions: Vec<VersionHitItem>,
}

#[derive(Serialize)]
pub struct MusicWorkHitItem {
    id: Uuid,
    title: String,
    subtitle: Option<String>,
}

#[derive(Serialize)]
pub struct VersionHitItem {
    id: Uuid,
    catalog_number: u32,
    kind: String,
    language: Option<String>,
    key: Option<String>,
    lyrics_excerpt: Option<String>,
}

#[derive(Serialize)]
pub struct SearchFiltersItem {
    keys: Vec<String>,
    bpm: Option<BpmBounds>,
    time_signatures: Vec<String>,
    languages: Vec<String>,
    themes: Vec<String>,
    score_types: Vec<String>,
}

#[derive(Serialize)]
pub struct BpmBounds {
    min: u16,
    max: u16,
}

impl From<FilterOptions> for SearchFiltersItem {
    fn from(options: FilterOptions) -> Self {
        Self {
            keys: options.keys,
            bpm: options.bpm.map(|(min, max)| BpmBounds { min, max }),
            time_signatures: options.time_signatures,
            languages: options.languages,
            themes: options.themes,
            score_types: options.score_types,
        }
    }
}

impl From<SearchHit> for SearchItem {
    fn from(hit: SearchHit) -> Self {
        Self {
            music_work: MusicWorkHitItem {
                id: hit.key.work.as_uuid(),
                title: hit.title,
                subtitle: hit.subtitle,
            },
            versions: hit.versions.into_iter().map(VersionHitItem::from).collect(),
        }
    }
}

impl From<PersonHit> for PersonItem {
    fn from(person: PersonHit) -> Self {
        Self {
            id: person.id.as_uuid(),
            name: person.name,
        }
    }
}

impl From<VersionHit> for VersionHitItem {
    fn from(version: VersionHit) -> Self {
        Self {
            id: version.id.as_uuid(),
            catalog_number: version.catalog_number,
            kind: version.kind,
            language: version.language,
            key: version.key,
            lyrics_excerpt: version.lyrics_excerpt,
        }
    }
}

impl From<ThemeHit> for ThemeItem {
    fn from(theme: ThemeHit) -> Self {
        Self {
            id: theme.id.as_uuid(),
            name: theme.name,
        }
    }
}

pub async fn search(
    State(state): State<Arc<AppState>>,
    Query(mut parameters): Query<Vec<(String, String)>>,
) -> Result<Json<SearchPage>, Problem> {
    let query = search_query(&mut parameters)?;
    let request = keyed_page_request(parameters, key)?;
    let results = application::search::search(state.search.as_ref(), &query, request).await?;
    let themes = results.themes.into_iter().map(ThemeItem::from).collect();
    let people = results.people.into_iter().map(PersonItem::from).collect();
    let page = results.works;
    let last = page.items.last().filter(|_| page.has_more);
    let next_cursor = last.map(|hit| cursor(hit.key));
    let items = page.items.into_iter().map(SearchItem::from).collect();
    Ok(Json(SearchPage {
        themes,
        people,
        items,
        next_cursor,
    }))
}

#[derive(Serialize)]
pub struct SuggestionList {
    music_works: Vec<WorkSuggestionItem>,
    people: Vec<PersonItem>,
    themes: Vec<ThemeItem>,
    lyrics: Vec<LyricsSuggestionItem>,
}

#[derive(Serialize)]
pub struct WorkSuggestionItem {
    id: Uuid,
    title: String,
    subtitle: Option<String>,
    catalog_number: Option<u32>,
}

#[derive(Serialize)]
pub struct LyricsSuggestionItem {
    version_id: Uuid,
    title: String,
    catalog_number: u32,
    language: Option<String>,
    lyrics_excerpt: String,
}

impl From<WorkSuggestion> for WorkSuggestionItem {
    fn from(work: WorkSuggestion) -> Self {
        Self {
            id: work.id.as_uuid(),
            title: work.title,
            subtitle: work.subtitle,
            catalog_number: work.catalog_number,
        }
    }
}

impl From<LyricsHit> for LyricsSuggestionItem {
    fn from(lyrics: LyricsHit) -> Self {
        Self {
            version_id: lyrics.version.as_uuid(),
            title: lyrics.title,
            catalog_number: lyrics.catalog_number,
            language: lyrics.language,
            lyrics_excerpt: lyrics.excerpt,
        }
    }
}

impl From<Suggestions> for SuggestionList {
    fn from(suggestions: Suggestions) -> Self {
        Self {
            music_works: suggestions.works.into_iter().map(WorkSuggestionItem::from).collect(),
            people: suggestions.people.into_iter().map(PersonItem::from).collect(),
            themes: suggestions.themes.into_iter().map(ThemeItem::from).collect(),
            lyrics: suggestions.lyrics.into_iter().map(LyricsSuggestionItem::from).collect(),
        }
    }
}

pub async fn suggest(
    State(state): State<Arc<AppState>>,
    Query(parameters): Query<Vec<(String, String)>>,
) -> Result<Json<SuggestionList>, Problem> {
    let text = only_text(parameters, SearchText::parse)?;
    let suggestions = application::search::suggest(state.search.as_ref(), &text).await?;
    Ok(Json(suggestions.into()))
}

pub async fn filters(State(state): State<Arc<AppState>>) -> Result<Json<SearchFiltersItem>, Problem> {
    let options = application::search::filter_options(state.search.as_ref()).await?;
    Ok(Json(options.into()))
}

fn cursor(key: SearchKey) -> String {
    format!("{}.{}", key.rank, key.work.as_uuid())
}

fn key(cursor: &str) -> Option<SearchKey> {
    let (rank, work) = cursor.split_once('.')?;
    Some(SearchKey {
        rank: rank.parse().ok()?,
        work: MusicWorkId::new(Uuid::parse_str(work).ok()?),
    })
}
