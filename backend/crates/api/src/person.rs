use std::sync::Arc;

use application::library::person::{
    add_credit, create_person, get_person, list_credits, list_person_credits, remove_credit, suggest_people,
    update_person,
};
use axum::extract::{Path, Query, State};
use axum::http::header::LOCATION;
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::{Extension, Json};
use domain::library::{
    Credit, CreditRole, CreditTarget, CreditedVersion, FieldChange, Person, PersonCredit, PersonCreditKey, PersonName,
};
use domain::shared::{Actor, MusicWorkId, PersonId, VersionId};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::AppState;
use crate::json::JsonBody;
use crate::library::{field_change, if_match, parsed, required, with_etag};
use crate::problem::{FieldError, Problem};
use crate::request::{idempotency_key, keyed_page_request, nfc, single};
use crate::score_file::uuid;

/// The body of `createPerson`.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewPerson {
    name: String,
}

/// The JSON Merge Patch of `updatePerson`.
#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields, default)]
pub struct PersonChange {
    #[serde(deserialize_with = "field_change")]
    name: FieldChange<String>,
}

#[derive(Serialize)]
pub struct List<T> {
    items: Vec<T>,
}

#[derive(Serialize)]
pub struct PersonItem {
    pub id: Uuid,
    pub name: String,
}

#[derive(Serialize)]
pub struct PersonBody {
    #[serde(flatten)]
    person: PersonItem,
    revision: u32,
}

#[derive(Serialize)]
pub struct CreditItem {
    role: &'static str,
    person: PersonItem,
}

#[derive(Serialize)]
pub struct PersonCreditPage {
    items: Vec<PersonCreditItem>,
    next_cursor: Option<String>,
}

#[derive(Serialize)]
struct PersonCreditItem {
    role: &'static str,
    music_work: CreditedMusicWork,
    version: Option<CreditedVersionItem>,
}

#[derive(Serialize)]
struct CreditedMusicWork {
    id: Uuid,
    title: String,
}

#[derive(Serialize)]
struct CreditedVersionItem {
    id: Uuid,
    catalog_number: u32,
    kind: &'static str,
    language: Option<String>,
}

impl From<Person> for PersonItem {
    fn from(person: Person) -> Self {
        Self {
            id: person.id.as_uuid(),
            name: person.name.as_str().to_owned(),
        }
    }
}

impl From<Credit> for CreditItem {
    fn from(credit: Credit) -> Self {
        Self {
            role: credit.role.as_str(),
            person: credit.person.into(),
        }
    }
}

impl From<PersonCredit> for PersonCreditItem {
    fn from(credit: PersonCredit) -> Self {
        Self {
            role: credit.role.as_str(),
            music_work: CreditedMusicWork {
                id: credit.work.as_uuid(),
                title: credit.title.as_str().to_owned(),
            },
            version: credit.version.map(CreditedVersionItem::from),
        }
    }
}

impl From<CreditedVersion> for CreditedVersionItem {
    fn from(version: CreditedVersion) -> Self {
        Self {
            id: version.id.as_uuid(),
            catalog_number: version.catalog_number.get(),
            kind: version.kind.as_str(),
            language: version.language.map(|language| language.as_str().to_owned()),
        }
    }
}

pub async fn list(
    State(state): State<Arc<AppState>>,
    Query(parameters): Query<Vec<(String, String)>>,
) -> Result<Json<List<PersonItem>>, Problem> {
    let (texts, others): (Vec<_>, Vec<_>) = parameters.into_iter().partition(|(name, _)| name == "q");
    if let Some((name, _)) = others.first() {
        return Err(Problem::validation(vec![FieldError::unknown(name)]));
    }
    let text = single(&texts, "/q", PersonName::parse)?;
    let people = suggest_people(state.people.as_ref(), &text).await?;
    Ok(Json(List {
        items: people.into_iter().map(PersonItem::from).collect(),
    }))
}

pub async fn get(State(state): State<Arc<AppState>>, Path(id): Path<String>) -> Result<impl IntoResponse, Problem> {
    let person = get_person(state.people.as_ref(), uuid(&id).map(PersonId::new)?).await?;
    Ok(record(person))
}

pub async fn create(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<NewPerson>,
) -> Result<impl IntoResponse, Problem> {
    let key = idempotency_key(&headers)?;
    let name =
        PersonName::parse(&nfc(&body.name)).map_err(|_| Problem::validation(vec![FieldError::invalid("/name")]))?;
    let person = create_person(state.people.as_ref(), state.clock.as_ref(), &actor, &name, key.as_ref()).await?;
    let location = format!("/api/v1/people/{}", person.id.as_uuid());
    Ok((StatusCode::CREATED, [(LOCATION, location)], record(person)))
}

pub async fn update(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<PersonChange>,
) -> Result<impl IntoResponse, Problem> {
    let revision = if_match(&headers)?;
    let id = uuid(&id).map(PersonId::new)?;
    let mut errors = Vec::new();
    let name = parsed(body.name, "/name", &mut errors, |name| PersonName::parse(&nfc(&name)));
    let name = required(name, "/name", &mut errors);
    if !errors.is_empty() {
        return Err(Problem::validation(errors));
    }
    let person = update_person(state.people.as_ref(), state.clock.as_ref(), &actor, id, revision, name).await?;
    Ok(record(person))
}

pub async fn credits(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Query(parameters): Query<Vec<(String, String)>>,
) -> Result<Json<PersonCreditPage>, Problem> {
    let id = uuid(&id).map(PersonId::new)?;
    let request = keyed_page_request(parameters, key)?;
    let page = list_person_credits(state.people.as_ref(), id, request).await?;
    let last = page.items.last().filter(|_| page.has_more);
    let next_cursor = last.map(|credit| cursor(credit.key()));
    let items = page.items.into_iter().map(PersonCreditItem::from).collect();
    Ok(Json(PersonCreditPage { items, next_cursor }))
}

pub async fn work_credits(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<Json<List<CreditItem>>, Problem> {
    credits_of(&state, work_target(&id)?).await
}

pub async fn version_credits(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<Json<List<CreditItem>>, Problem> {
    credits_of(&state, version_target(&id)?).await
}

/// The path parameters of one credit: the ID of the target, the role and the ID of the person.
type CreditPath = Path<(String, String, String)>;

pub async fn add_work_credit(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path((id, role, person)): CreditPath,
) -> Result<StatusCode, Problem> {
    add(&state, &actor, work_target(&id)?, &role, &person).await
}

pub async fn remove_work_credit(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path((id, role, person)): CreditPath,
) -> Result<StatusCode, Problem> {
    remove(&state, &actor, work_target(&id)?, &role, &person).await
}

pub async fn add_version_credit(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path((id, role, person)): CreditPath,
) -> Result<StatusCode, Problem> {
    add(&state, &actor, version_target(&id)?, &role, &person).await
}

pub async fn remove_version_credit(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path((id, role, person)): CreditPath,
) -> Result<StatusCode, Problem> {
    remove(&state, &actor, version_target(&id)?, &role, &person).await
}

async fn credits_of(state: &AppState, target: CreditTarget) -> Result<Json<List<CreditItem>>, Problem> {
    let credits = list_credits(state.people.as_ref(), target).await?;
    Ok(Json(List {
        items: credits.into_iter().map(CreditItem::from).collect(),
    }))
}

async fn add(
    state: &AppState,
    actor: &Actor,
    target: CreditTarget,
    role: &str,
    person: &str,
) -> Result<StatusCode, Problem> {
    let (role, person) = credit(target, role, person)?;
    add_credit(state.people.as_ref(), state.clock.as_ref(), actor, target, role, person).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn remove(
    state: &AppState,
    actor: &Actor,
    target: CreditTarget,
    role: &str,
    person: &str,
) -> Result<StatusCode, Problem> {
    let (role, person) = credit(target, role, person)?;
    remove_credit(state.people.as_ref(), state.clock.as_ref(), actor, target, role, person).await?;
    Ok(StatusCode::NO_CONTENT)
}

fn work_target(id: &str) -> Result<CreditTarget, Problem> {
    uuid(id).map(|id| CreditTarget::MusicWork(MusicWorkId::new(id)))
}

fn version_target(id: &str) -> Result<CreditTarget, Problem> {
    uuid(id).map(|id| CreditTarget::Version(VersionId::new(id)))
}

fn credit(target: CreditTarget, role: &str, person: &str) -> Result<(CreditRole, PersonId), Problem> {
    let person = uuid(person).map(PersonId::new)?;
    let role = target
        .role(role)
        .ok_or_else(|| Problem::validation(vec![FieldError::invalid("/role")]))?;
    Ok((role, person))
}

fn record(person: Person) -> impl IntoResponse {
    let revision = person.revision;
    let body = PersonBody {
        person: person.into(),
        revision: revision.0,
    };
    with_etag(revision, body)
}

fn cursor(key: PersonCreditKey) -> String {
    format!("{}.{}", key.role.as_str(), key.target)
}

fn key(cursor: &str) -> Option<PersonCreditKey> {
    let (role, target) = cursor.split_once('.')?;
    Some(PersonCreditKey {
        role: CreditRole::parse(role)?,
        target: Uuid::parse_str(target).ok()?,
    })
}
