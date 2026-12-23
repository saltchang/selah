use std::sync::Arc;

use axum::Json;
use axum::extract::{Query, State};
use domain::search::{SearchHit, SearchKey, SearchText, ThemeHit, VersionHit};
use domain::shared::MusicWorkId;
use serde::Serialize;
use uuid::Uuid;

use crate::AppState;
use crate::link::ThemeItem;
use crate::problem::{FieldError, Problem};
use crate::request::{keyed_page_request, nfc};

#[derive(Serialize)]
pub struct SearchPage {
    themes: Vec<ThemeItem>,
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

impl From<VersionHit> for VersionHitItem {
    fn from(version: VersionHit) -> Self {
        Self {
            id: version.id.as_uuid(),
            catalog_number: version.catalog_number,
            kind: version.kind,
            language: version.language,
            key: version.key,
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
    let text = search_text(&texts)?;
    let request = keyed_page_request(paging, key)?;
    let themes = application::search::search_themes(state.search.as_ref(), &text, request).await?;
    let page = application::search::search(state.search.as_ref(), &text, request).await?;
    let last = page.items.last().filter(|_| page.has_more);
    let next_cursor = last.map(|hit| cursor(hit.key));
    let items = page.items.into_iter().map(SearchItem::from).collect();
    let themes = themes.into_iter().map(ThemeItem::from).collect();
    Ok(Json(SearchPage {
        themes,
        items,
        next_cursor,
    }))
}

fn search_text(parameters: &[(String, String)]) -> Result<SearchText, Problem> {
    let refused = |code| {
        Problem::validation(vec![FieldError {
            pointer: "/q".to_owned(),
            code,
        }])
    };
    match parameters {
        [] => Err(refused("invalid")),
        [(_, text)] => SearchText::parse(&nfc(text)).map_err(|_| refused("invalid")),
        _ => Err(refused("duplicate")),
    }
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
