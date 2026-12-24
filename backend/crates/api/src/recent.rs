use std::sync::Arc;

use application::library::recent::{list_recent_versions, record_recent_version};
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Extension, Json};
use domain::library::RecentVersion;
use domain::shared::{Actor, VersionId};
use serde::Serialize;
use uuid::Uuid;

use crate::AppState;
use crate::problem::Problem;
use crate::score_file::uuid;

#[derive(Serialize)]
pub struct RecentVersionList {
    items: Vec<RecentVersionItem>,
}

#[derive(Serialize)]
struct RecentVersionItem {
    id: Uuid,
    catalog_number: u32,
    kind: &'static str,
    language: Option<String>,
    key: Option<String>,
    music_work: WorkName,
}

#[derive(Serialize)]
struct WorkName {
    id: Uuid,
    title: String,
}

impl From<RecentVersion> for RecentVersionItem {
    fn from(version: RecentVersion) -> Self {
        Self {
            id: version.id.as_uuid(),
            catalog_number: version.catalog_number.get(),
            kind: version.kind.as_str(),
            language: version.language.map(|language| language.as_str().to_owned()),
            key: version.key.map(|key| key.as_str().to_owned()),
            music_work: WorkName {
                id: version.work.as_uuid(),
                title: version.title.as_str().to_owned(),
            },
        }
    }
}

pub async fn list(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
) -> Result<Json<RecentVersionList>, Problem> {
    let versions = list_recent_versions(state.recent_versions.as_ref(), actor).await?;
    Ok(Json(RecentVersionList {
        items: versions.into_iter().map(RecentVersionItem::from).collect(),
    }))
}

pub async fn record(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
) -> Result<StatusCode, Problem> {
    let id = uuid(&id).map(VersionId::new)?;
    record_recent_version(state.recent_versions.as_ref(), state.clock.as_ref(), actor, id).await?;
    Ok(StatusCode::NO_CONTENT)
}
