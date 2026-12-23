use std::collections::BTreeSet;
use std::sync::Arc;

use application::idempotency::IdempotencyKey;
use application::library::{create_music_work, get_music_work, list_music_works, update_music_work};
use application::page::{Limit, Page, PageRequest};
use axum::extract::{Path, Query, State};
use axum::http::header::{ETAG, IF_MATCH, LOCATION};
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::{Extension, Json};
use domain::library::{
    FieldChange, LibraryError, MusicWork, MusicWorkSummary, Prose, Revision, Subtitle, WorkChange, WorkTitle, Year,
};
use domain::shared::{Actor, MusicWorkId};
use serde::{Deserialize, Deserializer, Serialize};
use unicode_normalization::UnicodeNormalization;
use uuid::Uuid;

use crate::AppState;
use crate::json::JsonBody;
use crate::problem::{FieldError, Problem};

const IDEMPOTENCY_KEY: &str = "idempotency-key";

/// The body of `createMusicWork`.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewMusicWork {
    title: String,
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
    let request = page_request(parameters)?;
    let page = list_music_works(state.music_works.as_ref(), request).await?;
    Ok(Json(page.into()))
}

pub async fn get(State(state): State<Arc<AppState>>, Path(id): Path<String>) -> Result<impl IntoResponse, Problem> {
    let work = get_music_work(state.music_works.as_ref(), music_work_id(&id)?).await?;
    Ok(with_etag(work.summary.revision, MusicWorkBody::from(work)))
}

pub async fn create(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<NewMusicWork>,
) -> Result<impl IntoResponse, Problem> {
    let key = idempotency_key(&headers)?;
    let title =
        WorkTitle::parse(&nfc(&body.title)).map_err(|_| Problem::validation(vec![FieldError::invalid("/title")]))?;
    let work = create_music_work(
        state.music_works.as_ref(),
        state.clock.as_ref(),
        &actor,
        &title,
        key.as_ref(),
    )
    .await?;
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

fn music_work_id(id: &str) -> Result<MusicWorkId, Problem> {
    Uuid::parse_str(id)
        .map(MusicWorkId::new)
        .map_err(|_| Problem::not_found())
}

/// The text in Unicode NFC (docs/architecture/security.md#輸入驗證).
pub(crate) fn nfc(text: &str) -> String {
    text.nfc().collect()
}

/// The change that the patch asks for, or a problem that names each invalid field.
fn work_change(body: MusicWorkChange) -> Result<WorkChange, Problem> {
    let mut errors = Vec::new();
    let title = parsed(body.title, "/title", &mut errors, |text| WorkTitle::parse(&nfc(&text)));
    let prose = |text: String| Prose::parse(&nfc(&text));
    let change = WorkChange {
        title: required(title, "/title", &mut errors),
        subtitle: parsed(body.subtitle, "/subtitle", &mut errors, |text| {
            Subtitle::parse(&nfc(&text))
        }),
        year: parsed(body.year, "/year", &mut errors, Year::new),
        background: parsed(body.background, "/background", &mut errors, prose),
        interpretation: parsed(body.interpretation, "/interpretation", &mut errors, prose),
    };
    if errors.is_empty() {
        Ok(change)
    } else {
        Err(Problem::validation(errors))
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

fn idempotency_key(headers: &HeaderMap) -> Result<Option<IdempotencyKey>, Problem> {
    let Some(value) = headers.get(IDEMPOTENCY_KEY) else {
        return Ok(None);
    };
    value
        .to_str()
        .ok()
        .and_then(IdempotencyKey::parse)
        .map(Some)
        .ok_or_else(|| Problem::validation(vec![FieldError::invalid(IDEMPOTENCY_KEY)]))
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
