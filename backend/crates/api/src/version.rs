use std::sync::Arc;

use application::library::version::{get_version, list_versions, update_version};
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use axum::response::IntoResponse;
use axum::{Extension, Json};
use domain::library::{
    Bpm, CatalogNumber, FieldChange, Language, LibraryError, MusicWorkSummary, MusicalKey, Prose, TimeSignature,
    Version, VersionChange, VersionKind,
};
use domain::shared::{Actor, MusicWorkId, VersionId};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::AppState;
use crate::json::JsonBody;
use crate::library::{MusicWorkItem, field_change, if_match, parsed, required, with_etag};
use crate::problem::Problem;
use crate::request::nfc;
use crate::score_file::{ScoreFileItem, uuid};

#[derive(Serialize)]
pub struct VersionList {
    items: Vec<VersionItem>,
}

#[derive(Serialize)]
pub struct VersionItem {
    id: Uuid,
    catalog_number: u32,
    kind: &'static str,
    language: Option<String>,
    key: Option<String>,
    time_signature: Option<String>,
    bpm: Option<u16>,
    copyright: Option<String>,
    revision: u32,
    score_files: Vec<ScoreFileItem>,
}

#[derive(Serialize)]
pub struct VersionRecord {
    #[serde(flatten)]
    version: VersionItem,
    music_work: MusicWorkItem,
}

/// The JSON Merge Patch of `updateVersion`.
#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub struct VersionPatch {
    #[serde(deserialize_with = "field_change")]
    catalog_number: FieldChange<i64>,
    #[serde(deserialize_with = "field_change")]
    kind: FieldChange<String>,
    #[serde(deserialize_with = "field_change")]
    language: FieldChange<String>,
    #[serde(deserialize_with = "field_change")]
    key: FieldChange<String>,
    #[serde(deserialize_with = "field_change")]
    time_signature: FieldChange<String>,
    #[serde(deserialize_with = "field_change")]
    bpm: FieldChange<i64>,
    #[serde(deserialize_with = "field_change")]
    copyright: FieldChange<String>,
}

impl From<Version> for VersionItem {
    fn from(version: Version) -> Self {
        let details = version.details;
        Self {
            id: version.id.as_uuid(),
            catalog_number: details.catalog_number.get(),
            kind: details.kind.as_str(),
            language: details.language.map(|language| language.as_str().to_owned()),
            key: details.key.map(|key| key.as_str().to_owned()),
            time_signature: details.time_signature.map(|signature| signature.to_string()),
            bpm: details.bpm.map(Bpm::get),
            copyright: details.copyright.map(|text| text.as_str().to_owned()),
            revision: version.revision.0,
            score_files: version.score_files.into_iter().map(ScoreFileItem::from).collect(),
        }
    }
}

pub async fn list(State(state): State<Arc<AppState>>, Path(id): Path<String>) -> Result<Json<VersionList>, Problem> {
    let work = uuid(&id).map(MusicWorkId::new)?;
    let versions = list_versions(state.versions.as_ref(), work).await?;
    Ok(Json(VersionList {
        items: versions.into_iter().map(VersionItem::from).collect(),
    }))
}

pub async fn get(State(state): State<Arc<AppState>>, Path(id): Path<String>) -> Result<impl IntoResponse, Problem> {
    let id = uuid(&id).map(VersionId::new)?;
    let found = get_version(state.versions.as_ref(), state.music_works.as_ref(), id).await?;
    Ok(record(found))
}

pub async fn update(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<VersionPatch>,
) -> Result<impl IntoResponse, Problem> {
    let revision = if_match(&headers)?;
    let id = uuid(&id).map(VersionId::new)?;
    let change = version_change(body)?;
    let updated = update_version(
        state.versions.as_ref(),
        state.music_works.as_ref(),
        state.clock.as_ref(),
        &actor,
        id,
        revision,
        change,
    )
    .await?;
    Ok(record(updated))
}

fn record((version, work): (Version, MusicWorkSummary)) -> impl IntoResponse {
    with_etag(
        version.revision,
        VersionRecord {
            version: version.into(),
            music_work: work.into(),
        },
    )
}

/// The change that the patch asks for, or a problem that names each invalid field.
fn version_change(body: VersionPatch) -> Result<VersionChange, Problem> {
    let mut errors = Vec::new();
    let number = parsed(body.catalog_number, "/catalog_number", &mut errors, CatalogNumber::new);
    let kind = parsed(body.kind, "/kind", &mut errors, |kind| {
        VersionKind::parse(&kind).ok_or(LibraryError::InvalidKind)
    });
    let change = VersionChange {
        catalog_number: required(number, "/catalog_number", &mut errors),
        kind: required(kind, "/kind", &mut errors),
        language: parsed(body.language, "/language", &mut errors, |tag| Language::parse(&tag)),
        key: parsed(body.key, "/key", &mut errors, |key| MusicalKey::parse(&key)),
        time_signature: parsed(body.time_signature, "/time_signature", &mut errors, |signature| {
            TimeSignature::parse(&signature)
        }),
        bpm: parsed(body.bpm, "/bpm", &mut errors, Bpm::new),
        copyright: parsed(body.copyright, "/copyright", &mut errors, |text| {
            Prose::parse(&nfc(&text))
        }),
    };
    if errors.is_empty() {
        Ok(change)
    } else {
        Err(Problem::validation(errors))
    }
}
