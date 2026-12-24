use std::sync::Arc;

use application::error::AppError;
use application::library::link::list_works_with_theme;
use application::library::{create_music_work, delete_music_work, get_music_work, list_music_works, update_music_work};
use application::page::Page;
use axum::extract::{Path, Query, State};
use axum::http::header::{ETAG, IF_MATCH, LOCATION};
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::{Extension, Json};
use domain::library::{
    self, FieldChange, LibraryError, MusicWork, MusicWorkSummary, Prose, Revision, Subtitle, ThemeName, WorkChange,
    WorkDetails, WorkTitle, Year,
};
use domain::shared::{Actor, MusicWorkId};
use serde::{Deserialize, Deserializer, Serialize};
use uuid::Uuid;

use crate::AppState;
use crate::json::{JsonBody, NewResource};
use crate::problem::{FieldError, Problem};
use crate::request::{nfc, page_request};
use crate::version::{VersionPatch, version_change};

/// The JSON pointer of the first version in the body of `createMusicWork`.
const VERSION: &str = "/version";

/// The body of `createMusicWork`.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewMusicWork {
    title: String,
    #[serde(default, deserialize_with = "field_change")]
    subtitle: FieldChange<String>,
    #[serde(default, deserialize_with = "field_change")]
    year: FieldChange<i64>,
    #[serde(default, deserialize_with = "field_change")]
    background: FieldChange<String>,
    #[serde(default, deserialize_with = "field_change")]
    interpretation: FieldChange<String>,
    #[serde(default)]
    version: VersionPatch,
}

/// The JSON Merge Patch of `updateMusicWork`.
#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub struct MusicWorkChange {
    #[serde(deserialize_with = "field_change")]
    title: FieldChange<String>,
    #[serde(deserialize_with = "field_change")]
    subtitle: FieldChange<String>,
    #[serde(deserialize_with = "field_change")]
    year: FieldChange<i64>,
    #[serde(deserialize_with = "field_change")]
    background: FieldChange<String>,
    #[serde(deserialize_with = "field_change")]
    interpretation: FieldChange<String>,
}

/// Reads a field that is present: `null` removes the value.
pub(crate) fn field_change<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<FieldChange<T>, D::Error> {
    Option::deserialize(deserializer).map(|value| value.map_or(FieldChange::Clear, FieldChange::Set))
}

#[derive(Serialize)]
pub struct MusicWorkPage {
    items: Vec<MusicWorkItem>,
    next_cursor: Option<String>,
}

#[derive(Serialize)]
pub struct MusicWorkItem {
    id: Uuid,
    title: String,
    version_count: u32,
    revision: u32,
}

#[derive(Serialize)]
pub struct MusicWorkBody {
    #[serde(flatten)]
    summary: MusicWorkItem,
    subtitle: Option<String>,
    year: Option<u16>,
    background: Option<String>,
    interpretation: Option<String>,
}

impl From<MusicWork> for MusicWorkBody {
    fn from(MusicWork { summary, details }: MusicWork) -> Self {
        let prose = |text: Option<Prose>| text.map(|text| text.as_str().to_owned());
        Self {
            summary: summary.into(),
            subtitle: details.subtitle.map(|subtitle| subtitle.as_str().to_owned()),
            year: details.year.map(Year::get),
            background: prose(details.background),
            interpretation: prose(details.interpretation),
        }
    }
}

impl From<MusicWorkSummary> for MusicWorkItem {
    fn from(work: MusicWorkSummary) -> Self {
        Self {
            id: work.id.as_uuid(),
            title: work.title.as_str().to_owned(),
            version_count: work.version_count,
            revision: work.revision.0,
        }
    }
}

impl From<Page<MusicWorkSummary>> for MusicWorkPage {
    fn from(page: Page<MusicWorkSummary>) -> Self {
        let next_cursor = page
            .has_more
            .then(|| page.items.last().map(|work| cursor(work.id)))
            .flatten();
        let items = page.items.into_iter().map(MusicWorkItem::from).collect();
        Self { items, next_cursor }
    }
}

// shortcut: the cursor is the last work's ID in plain text; encode it once a list sorts by more than the ID.
fn cursor(id: MusicWorkId) -> String {
    id.as_uuid().to_string()
}

pub async fn list(
    State(state): State<Arc<AppState>>,
    Query(parameters): Query<Vec<(String, String)>>,
) -> Result<Json<MusicWorkPage>, Problem> {
    let (themes, paging): (Vec<_>, Vec<_>) = parameters.into_iter().partition(|(name, _)| name == "theme");
    let theme = theme(&themes)?;
    let request = page_request(paging, MusicWorkId::new)?;
    let page = match theme {
        Some(theme) => list_works_with_theme(state.links.as_ref(), &theme, request).await?,
        None => list_music_works(state.music_works.as_ref(), request).await?,
    };
    Ok(Json(page.into()))
}

fn theme(parameters: &[(String, String)]) -> Result<Option<ThemeName>, Problem> {
    match parameters {
        [] => Ok(None),
        [(_, name)] => ThemeName::parse(&nfc(name))
            .map(Some)
            .map_err(|_| Problem::validation(vec![FieldError::invalid("/theme")])),
        _ => Err(Problem::validation(vec![FieldError {
            pointer: "/theme".to_owned(),
            code: "duplicate",
        }])),
    }
}

pub async fn get(State(state): State<Arc<AppState>>, Path(id): Path<String>) -> Result<impl IntoResponse, Problem> {
    let work = get_music_work(state.music_works.as_ref(), music_work_id(&id)?).await?;
    Ok(with_etag(work.summary.revision, MusicWorkBody::from(work)))
}

pub async fn create(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    NewResource { body, request }: NewResource<NewMusicWork>,
) -> Result<impl IntoResponse, Problem> {
    let new = new_work(body)?;
    let work = create_music_work(
        state.music_works.as_ref(),
        state.clock.as_ref(),
        &actor,
        &new,
        request.as_ref(),
    )
    .await
    .map_err(|error| match error {
        AppError::CatalogNumberTaken => Problem::from(error).within(VERSION),
        _ => error.into(),
    })?;
    let location = format!("/api/v1/music-works/{}", work.id.as_uuid());
    Ok((
        StatusCode::CREATED,
        [(LOCATION, location)],
        with_etag(work.revision, MusicWorkItem::from(work)),
    ))
}

pub async fn update(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<MusicWorkChange>,
) -> Result<impl IntoResponse, Problem> {
    let revision = if_match(&headers)?;
    let id = music_work_id(&id)?;
    let change = work_change(body)?;
    let work = update_music_work(
        state.music_works.as_ref(),
        state.clock.as_ref(),
        &actor,
        id,
        revision,
        change,
    )
    .await?;
    Ok(with_etag(work.summary.revision, MusicWorkBody::from(work)))
}

pub async fn remove(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
) -> Result<StatusCode, Problem> {
    let id = music_work_id(&id)?;
    delete_music_work(state.music_works.as_ref(), state.clock.as_ref(), &actor, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) fn music_work_id(id: &str) -> Result<MusicWorkId, Problem> {
    Uuid::parse_str(id)
        .map(MusicWorkId::new)
        .map_err(|_| Problem::not_found())
}

/// The music work that the body asks for, or a problem that names each invalid field of the work and its version.
fn new_work(body: NewMusicWork) -> Result<library::NewMusicWork, Problem> {
    let mut errors = Vec::new();
    let work = MusicWorkChange {
        title: FieldChange::Set(body.title),
        subtitle: body.subtitle,
        year: body.year,
        background: body.background,
        interpretation: body.interpretation,
    };
    let work = work_fields(work, &mut errors);
    let version = version_change(body.version).map_err(|problem| errors.extend(problem.within(VERSION).errors));
    match (work.title, version) {
        (Some(title), Ok(version)) if errors.is_empty() => Ok(library::NewMusicWork {
            title,
            details: WorkDetails {
                subtitle: work.subtitle.apply(None),
                year: work.year.apply(None),
                background: work.background.apply(None),
                interpretation: work.interpretation.apply(None),
            },
            version,
        }),
        _ => Err(Problem::validation(errors)),
    }
}

/// The change that the patch asks for, or a problem that names each invalid field.
fn work_change(body: MusicWorkChange) -> Result<WorkChange, Problem> {
    let mut errors = Vec::new();
    let change = work_fields(body, &mut errors);
    if errors.is_empty() {
        Ok(change)
    } else {
        Err(Problem::validation(errors))
    }
}

/// The change with its valid fields. Each invalid field adds an error.
fn work_fields(body: MusicWorkChange, errors: &mut Vec<FieldError>) -> WorkChange {
    let title = parsed(body.title, "/title", errors, |text| WorkTitle::parse(&nfc(&text)));
    let prose = |text: String| Prose::parse(&nfc(&text));
    WorkChange {
        title: required(title, "/title", errors),
        subtitle: parsed(body.subtitle, "/subtitle", errors, |text| Subtitle::parse(&nfc(&text))),
        year: parsed(body.year, "/year", errors, Year::new),
        background: parsed(body.background, "/background", errors, prose),
        interpretation: parsed(body.interpretation, "/interpretation", errors, prose),
    }
}

/// The field with its value parsed. An invalid value adds an error at `pointer` and changes nothing.
pub(crate) fn parsed<T, U>(
    field: FieldChange<T>,
    pointer: &str,
    errors: &mut Vec<FieldError>,
    parse: impl Fn(T) -> Result<U, LibraryError>,
) -> FieldChange<U> {
    let value = match field {
        FieldChange::Keep => return FieldChange::Keep,
        FieldChange::Clear => return FieldChange::Clear,
        FieldChange::Set(value) => value,
    };
    parse(value).map_or_else(
        |_| {
            errors.push(FieldError::invalid(pointer));
            FieldChange::Keep
        },
        FieldChange::Set,
    )
}

/// The new value of a field that is never empty. Removing the value adds an error at `pointer`.
pub(crate) fn required<T>(field: FieldChange<T>, pointer: &str, errors: &mut Vec<FieldError>) -> Option<T> {
    match field {
        FieldChange::Set(value) => Some(value),
        FieldChange::Keep => None,
        FieldChange::Clear => {
            errors.push(FieldError::invalid(pointer));
            None
        }
    }
}

/// The body with the revision as the `ETag` that a change sends back in `If-Match`.
pub(crate) fn with_etag(revision: Revision, body: impl Serialize) -> impl IntoResponse {
    let etag = format!("\"{}\"", revision.0);
    ([(ETAG, etag)], Json(body))
}

/// The revision of a strong `If-Match` value such as `"3"`. Any other value matches no revision.
pub(crate) fn if_match(headers: &HeaderMap) -> Result<Revision, Problem> {
    let value = headers.get(IF_MATCH).ok_or_else(Problem::precondition_required)?;
    value
        .to_str()
        .ok()
        .and_then(|value| value.strip_prefix('"')?.strip_suffix('"')?.parse().ok())
        .map(Revision)
        .ok_or_else(Problem::precondition_failed)
}
