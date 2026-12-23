use std::sync::Arc;

use application::library::link::{
    add_related_work, add_scripture_reference, add_work_theme, list_related_works, list_scripture_references,
    list_themes, list_work_themes, remove_related_work, remove_scripture_reference, remove_work_theme,
};
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Extension, Json};
use domain::library::{
    PassageField, RelatedPair, RelatedWork, ScriptureBook, ScripturePassage, ScriptureReference, Theme, ThemeName,
};
use domain::shared::{Actor, MusicWorkId, ScriptureReferenceId, ThemeId};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::AppState;
use crate::json::JsonBody;
use crate::library::music_work_id;
use crate::problem::{FieldError, Problem};
use crate::request::nfc;

#[derive(Serialize)]
pub struct Items<T> {
    items: Vec<T>,
}

#[derive(Serialize)]
pub struct ThemeItem {
    pub id: Uuid,
    pub name: String,
}

#[derive(Serialize)]
pub struct ScriptureReferenceItem {
    id: Uuid,
    book: &'static str,
    start_chapter: u8,
    start_verse: Option<u8>,
    end_chapter: u8,
    end_verse: Option<u8>,
}

#[derive(Serialize)]
pub struct RelatedWorkItem {
    id: Uuid,
    title: String,
    subtitle: Option<String>,
}

/// The body of `addWorkTheme`.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewTheme {
    name: String,
}

/// The body of `addScriptureReference`.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewScriptureReference {
    book: String,
    start_chapter: i64,
    start_verse: Option<i64>,
    end_chapter: Option<i64>,
    end_verse: Option<i64>,
}

/// The body of `addRelatedWork`.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewRelatedWork {
    music_work_id: String,
}

impl From<Theme> for ThemeItem {
    fn from(theme: Theme) -> Self {
        Self {
            id: theme.id.as_uuid(),
            name: theme.name.as_str().to_owned(),
        }
    }
}

impl From<ScriptureReference> for ScriptureReferenceItem {
    fn from(ScriptureReference { id, passage }: ScriptureReference) -> Self {
        let (start, end) = (passage.start(), passage.end());
        Self {
            id: id.as_uuid(),
            book: passage.book().code(),
            start_chapter: start.chapter,
            start_verse: start.verse,
            end_chapter: end.chapter,
            end_verse: end.verse,
        }
    }
}

impl From<RelatedWork> for RelatedWorkItem {
    fn from(work: RelatedWork) -> Self {
        Self {
            id: work.id.as_uuid(),
            title: work.title,
            subtitle: work.subtitle,
        }
    }
}

fn items<T, U: From<T>>(values: Vec<T>) -> Json<Items<U>> {
    Json(Items {
        items: values.into_iter().map(U::from).collect(),
    })
}

fn invalid(pointer: &str) -> Problem {
    Problem::validation(vec![FieldError::invalid(pointer)])
}

/// The ID in the last part of a path. A value that is no UUID names nothing.
fn id_in_path(id: &str) -> Result<Uuid, Problem> {
    Uuid::parse_str(id).map_err(|_| Problem::not_found())
}

pub async fn themes(State(state): State<Arc<AppState>>) -> Result<Json<Items<ThemeItem>>, Problem> {
    Ok(items(list_themes(state.links.as_ref()).await?))
}

pub async fn work_themes(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<Json<Items<ThemeItem>>, Problem> {
    Ok(items(
        list_work_themes(state.links.as_ref(), music_work_id(&id)?).await?,
    ))
}

pub async fn add_theme(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
    JsonBody(body): JsonBody<NewTheme>,
) -> Result<(StatusCode, Json<ThemeItem>), Problem> {
    let work = music_work_id(&id)?;
    let name = ThemeName::parse(&nfc(&body.name)).map_err(|_| invalid("/name"))?;
    let theme = add_work_theme(state.links.as_ref(), state.clock.as_ref(), &actor, work, &name).await?;
    Ok((StatusCode::CREATED, Json(theme.into())))
}

pub async fn remove_theme(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path((id, theme)): Path<(String, String)>,
) -> Result<StatusCode, Problem> {
    let (work, theme) = (music_work_id(&id)?, ThemeId::new(id_in_path(&theme)?));
    remove_work_theme(state.links.as_ref(), state.clock.as_ref(), &actor, work, theme).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn scripture_references(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<Json<Items<ScriptureReferenceItem>>, Problem> {
    let references = list_scripture_references(state.links.as_ref(), music_work_id(&id)?).await?;
    Ok(items(references))
}

pub async fn add_reference(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
    JsonBody(body): JsonBody<NewScriptureReference>,
) -> Result<(StatusCode, Json<ScriptureReferenceItem>), Problem> {
    let work = music_work_id(&id)?;
    let passage = passage(&body)?;
    let reference = add_scripture_reference(state.links.as_ref(), state.clock.as_ref(), &actor, work, passage).await?;
    Ok((StatusCode::CREATED, Json(reference.into())))
}

fn passage(body: &NewScriptureReference) -> Result<ScripturePassage, Problem> {
    let book = ScriptureBook::parse(&body.book).ok_or_else(|| invalid("/book"))?;
    let start = (body.start_chapter, body.start_verse);
    let end = (body.end_chapter, body.end_verse);
    ScripturePassage::new(book, start, end).map_err(|field| {
        invalid(match field {
            PassageField::StartChapter => "/start_chapter",
            PassageField::StartVerse => "/start_verse",
            PassageField::EndChapter => "/end_chapter",
            PassageField::EndVerse => "/end_verse",
        })
    })
}

pub async fn remove_reference(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path((id, reference)): Path<(String, String)>,
) -> Result<StatusCode, Problem> {
    let work = music_work_id(&id)?;
    let reference = ScriptureReferenceId::new(id_in_path(&reference)?);
    remove_scripture_reference(state.links.as_ref(), state.clock.as_ref(), &actor, work, reference).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn related_works(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<Json<Items<RelatedWorkItem>>, Problem> {
    Ok(items(
        list_related_works(state.links.as_ref(), music_work_id(&id)?).await?,
    ))
}

pub async fn relate(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
    JsonBody(body): JsonBody<NewRelatedWork>,
) -> Result<(StatusCode, Json<RelatedWorkItem>), Problem> {
    let work = music_work_id(&id)?;
    let refused = || invalid("/music_work_id");
    let other = Uuid::parse_str(&body.music_work_id).map_err(|_| refused())?;
    let pair = RelatedPair::new(work, MusicWorkId::new(other)).map_err(|_| refused())?;
    let related = add_related_work(state.links.as_ref(), state.clock.as_ref(), &actor, pair).await?;
    let related = related.ok_or_else(refused)?;
    Ok((StatusCode::CREATED, Json(related.into())))
}

pub async fn unrelate(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path((id, related)): Path<(String, String)>,
) -> Result<StatusCode, Problem> {
    let (work, other) = (music_work_id(&id)?, MusicWorkId::new(id_in_path(&related)?));
    remove_related_work(state.links.as_ref(), state.clock.as_ref(), &actor, work, other).await?;
    Ok(StatusCode::NO_CONTENT)
}
