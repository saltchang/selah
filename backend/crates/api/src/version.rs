use std::sync::Arc;

use application::library::version::{create_version, delete_version, get_version, list_versions, update_version};
use axum::extract::{Path, State};
use axum::http::header::LOCATION;
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::{Extension, Json};
use domain::library::{
    Bpm, CatalogNumber, FieldChange, Language, LibraryError, LyricSection, Lyrics, MusicWorkSummary, MusicalKey, Prose,
    SectionKind, SectionLabel, TimeSignature, Version, VersionChange, VersionKind,
};
use domain::shared::{Actor, MusicWorkId, VersionId};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::AppState;
use crate::json::{JsonBody, NewResource};
use crate::library::{MusicWorkItem, field_change, if_match, parsed, required, with_etag};
use crate::problem::{FieldError, Problem};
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
    lyrics: Vec<SectionItem>,
    revision: u32,
    score_files: Vec<ScoreFileItem>,
}

/// A section of the lyrics, in a response and in the JSON Merge Patch.
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct SectionItem {
    kind: String,
    label: String,
    text: String,
}

#[derive(Serialize)]
pub struct VersionRecord {
    #[serde(flatten)]
    version: VersionItem,
    music_work: MusicWorkItem,
}

/// The JSON Merge Patch of `updateVersion`, and the fields of a new version.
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
    #[serde(deserialize_with = "field_change")]
    lyrics: FieldChange<Vec<SectionItem>>,
}

impl From<&LyricSection> for SectionItem {
    fn from(section: &LyricSection) -> Self {
        Self {
            kind: section.kind.as_str().to_owned(),
            label: section.label.as_str().to_owned(),
            text: section.text.as_str().to_owned(),
        }
    }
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
            lyrics: details.lyrics.sections().iter().map(SectionItem::from).collect(),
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

pub async fn create(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
    NewResource { body, request }: NewResource<VersionPatch>,
) -> Result<impl IntoResponse, Problem> {
    let work = uuid(&id).map(MusicWorkId::new)?;
    let created = create_version(
        state.versions.as_ref(),
        state.music_works.as_ref(),
        state.clock.as_ref(),
        &actor,
        work,
        &version_change(body)?,
        request.as_ref(),
    )
    .await?;
    let location = format!("/api/v1/versions/{}", created.0.id.as_uuid());
    Ok((StatusCode::CREATED, [(LOCATION, location)], record(created)))
}

pub async fn remove(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
) -> Result<StatusCode, Problem> {
    let id = uuid(&id).map(VersionId::new)?;
    delete_version(state.versions.as_ref(), state.clock.as_ref(), &actor, id).await?;
    Ok(StatusCode::NO_CONTENT)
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

/// The new lyrics. Each invalid field of a section adds an error at its own pointer.
fn lyrics_change(field: FieldChange<Vec<SectionItem>>, errors: &mut Vec<FieldError>) -> Option<Lyrics> {
    let items = required(field, "/lyrics", errors)?;
    let sections: Vec<_> = items
        .iter()
        .enumerate()
        .map(|(index, item)| section(index, item, errors))
        .collect();
    let sections = sections.into_iter().collect::<Option<_>>()?;
    Lyrics::new(sections)
        .map_err(|_| errors.push(FieldError::invalid("/lyrics")))
        .ok()
}

fn section(index: usize, item: &SectionItem, errors: &mut Vec<FieldError>) -> Option<LyricSection> {
    let mut invalid = |name| errors.push(FieldError::invalid(&format!("/lyrics/{index}/{name}")));
    let kind = SectionKind::parse(&item.kind).map_err(|_| invalid("kind")).ok();
    let label = SectionLabel::parse(&nfc(&item.label))
        .map_err(|_| invalid("label"))
        .ok();
    let text = Prose::parse(&nfc(&item.text)).map_err(|_| invalid("text")).ok();
    Some(LyricSection {
        kind: kind?,
        label: label?,
        text: text?,
    })
}

/// The change that the patch asks for, or a problem that names each invalid field.
pub(crate) fn version_change(body: VersionPatch) -> Result<VersionChange, Problem> {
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
        lyrics: lyrics_change(body.lyrics, &mut errors),
    };
    if errors.is_empty() {
        Ok(change)
    } else {
        Err(Problem::validation(errors))
    }
}
