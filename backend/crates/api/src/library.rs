use std::collections::BTreeSet;
use std::sync::Arc;

use application::library::list_music_works;
use application::page::{Limit, Page, PageRequest};
use axum::Json;
use axum::extract::rejection::QueryRejection;
use axum::extract::{Query, State};
use domain::library::MusicWorkSummary;
use domain::shared::MusicWorkId;
use serde::Serialize;
use uuid::Uuid;

use crate::AppState;
use crate::problem::{FieldError, Problem};

#[derive(Serialize)]
pub struct MusicWorkPage {
    items: Vec<MusicWorkItem>,
    next_cursor: Option<String>,
}

#[derive(Serialize)]
struct MusicWorkItem {
    id: Uuid,
    title: String,
    version_count: u32,
}

impl From<Page<MusicWorkSummary>> for MusicWorkPage {
    fn from(page: Page<MusicWorkSummary>) -> Self {
        let next_cursor = page
            .has_more
            .then(|| page.items.last().map(|work| cursor(work.id)))
            .flatten();
        let items = page
            .items
            .into_iter()
            .map(|work| MusicWorkItem {
                id: work.id.as_uuid(),
                title: work.title.as_str().to_owned(),
                version_count: work.version_count,
            })
            .collect();
        Self { items, next_cursor }
    }
}

// shortcut: the cursor is the last work's ID in plain text; encode it once a list sorts by more than the ID.
fn cursor(id: MusicWorkId) -> String {
    id.as_uuid().to_string()
}

pub async fn list(
    State(state): State<Arc<AppState>>,
    query: Result<Query<Vec<(String, String)>>, QueryRejection>,
) -> Result<Json<MusicWorkPage>, Problem> {
    let Query(parameters) = query.map_err(|_| Problem::bad_request())?;
    let request = page_request(parameters)?;
    let page = list_music_works(state.music_works.as_ref(), request).await?;
    Ok(Json(page.into()))
}

fn page_request(parameters: Vec<(String, String)>) -> Result<PageRequest<MusicWorkId>, Problem> {
    let mut request = PageRequest {
        after: None,
        limit: Limit::MAX,
    };
    let mut seen = BTreeSet::new();
    let errors: Vec<FieldError> = parameters
        .into_iter()
        .filter_map(|(name, value)| {
            let applied = match name.as_str() {
                "limit" | "cursor" if !seen.insert(name.clone()) => Err("duplicate"),
                "limit" => value
                    .parse()
                    .ok()
                    .and_then(Limit::new)
                    .map(|limit| request.limit = limit)
                    .ok_or("invalid"),
                "cursor" => Uuid::parse_str(&value)
                    .map(|id| request.after = Some(MusicWorkId::new(id)))
                    .map_err(|_| "invalid"),
                _ => Err("unknown"),
            };
            applied.err().map(|code| FieldError {
                pointer: format!("/{}", name.replace('~', "~0").replace('/', "~1")),
                code,
            })
        })
        .collect();
    if errors.is_empty() {
        Ok(request)
    } else {
        Err(Problem::validation(errors))
    }
}
