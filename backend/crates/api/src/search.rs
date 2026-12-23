use std::sync::Arc;

use axum::Json;
use axum::extract::{Query, State};
use domain::search::{PersonHit, SearchHit, SearchKey, SearchText, ThemeHit, VersionHit};
use domain::shared::MusicWorkId;
use serde::Serialize;
use uuid::Uuid;

use crate::AppState;
use crate::link::ThemeItem;
use crate::person::PersonItem;
use crate::problem::Problem;
use crate::request::{keyed_page_request, single};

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
    Query(parameters): Query<Vec<(String, String)>>,
) -> Result<Json<SearchPage>, Problem> {
    let (texts, paging): (Vec<_>, Vec<_>) = parameters.into_iter().partition(|(name, _)| name == "q");
    let text = single(&texts, "/q", SearchText::parse)?;
    let request = keyed_page_request(paging, key)?;
    let results = application::search::search(state.search.as_ref(), &text, request).await?;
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
