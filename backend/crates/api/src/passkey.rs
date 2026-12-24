use std::sync::Arc;

use application::error::AppError;
use application::identity::passkey::{Passkeys, StartedPasskey};
use axum::extract::{Path, State};
use axum::http::header::SET_COOKIE;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{AppendHeaders, IntoResponse};
use axum::{Extension, Json};
use domain::identity::{PASSKEY_CHALLENGE_LIFETIME, Passkey, PasskeyName};
use domain::shared::{Actor, PasskeyId};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::identity::{cookie, cookie_token, credentials, session_cookie};
use crate::json::JsonBody;
use crate::problem::{FieldError, Problem};

const PASSKEY_COOKIE: &str = "__Host-selah_passkey";
/// Its own cookie, so a re-authentication leaves the registration that asked for it in place.
const REAUTHENTICATION_COOKIE: &str = "__Host-selah_passkey_reauthentication";

#[derive(Serialize)]
pub struct PasskeyList {
    items: Vec<PasskeyItem>,
}

#[derive(Serialize)]
struct PasskeyItem {
    id: Uuid,
    name: String,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    last_used_at: Option<OffsetDateTime>,
}

impl From<Passkey> for PasskeyItem {
    fn from(passkey: Passkey) -> Self {
        Self {
            id: passkey.id.as_uuid(),
            name: passkey.name.as_str().to_owned(),
            created_at: passkey.created_at.into(),
            last_used_at: passkey.last_used_at.map(OffsetDateTime::from),
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewPasskey {
    name: String,
}

#[derive(Serialize)]
struct PasskeyOptions {
    options: Value,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PasskeyAnswer {
    credential: Map<String, Value>,
}

impl PasskeyAnswer {
    fn into_json(self) -> String {
        Value::Object(self.credential).to_string()
    }
}

fn offered(state: &AppState) -> Result<&Passkeys, Problem> {
    state.passkeys.as_deref().ok_or_else(Problem::not_found)
}

/// The options for the browser, with the cookie that binds the attempt to it.
fn started(
    name: &str,
    StartedPasskey { browser, options }: StartedPasskey,
) -> Result<impl IntoResponse + use<>, Problem> {
    let options = serde_json::from_str(&options).map_err(|error| AppError::Unexpected(error.to_string()))?;
    let attempt = cookie(name, browser.expose(), PASSKEY_CHALLENGE_LIFETIME.as_secs());
    Ok(([(SET_COOKIE, attempt)], Json(PasskeyOptions { options })))
}

fn no_attempt(name: &str) -> String {
    cookie(name, "", 0)
}

pub async fn list(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
) -> Result<Json<PasskeyList>, Problem> {
    let passkeys = offered(&state)?.list(actor.member).await?;
    let items = passkeys.into_iter().map(PasskeyItem::from).collect();
    Ok(Json(PasskeyList { items }))
}

pub async fn start_registration(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    JsonBody(body): JsonBody<NewPasskey>,
) -> Result<impl IntoResponse, Problem> {
    let passkeys = offered(&state)?;
    let name = PasskeyName::parse(&body.name).map_err(|_| Problem::validation(vec![FieldError::invalid("/name")]))?;
    started(PASSKEY_COOKIE, passkeys.start_registration(actor.member, name).await?)
}

pub async fn finish_registration(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<PasskeyAnswer>,
) -> Result<impl IntoResponse, Problem> {
    let passkeys = offered(&state)?;
    let (session, _) = credentials(&headers).ok_or_else(Problem::unauthenticated)?;
    let browser = cookie_token(&headers, PASSKEY_COOKIE).ok_or(AppError::PasskeyRefused)?;
    passkeys
        .finish_registration(actor.member, &session, &browser, &body.into_json())
        .await?;
    Ok((StatusCode::NO_CONTENT, [(SET_COOKIE, no_attempt(PASSKEY_COOKIE))]))
}

pub async fn remove(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
) -> Result<StatusCode, Problem> {
    let passkeys = offered(&state)?;
    let id = Uuid::parse_str(&id).map_err(|_| Problem::not_found())?;
    passkeys.remove(actor.member, PasskeyId::new(id)).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn start_sign_in(State(state): State<Arc<AppState>>) -> Result<impl IntoResponse, Problem> {
    started(PASSKEY_COOKIE, offered(&state)?.start_sign_in().await?)
}

pub async fn finish_sign_in(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<PasskeyAnswer>,
) -> Result<impl IntoResponse, Problem> {
    let passkeys = offered(&state)?;
    let browser = cookie_token(&headers, PASSKEY_COOKIE).ok_or_else(Problem::unauthenticated)?;
    let session = passkeys.finish_sign_in(&browser, &body.into_json()).await?;
    let cookies = [session_cookie(&session), no_attempt(PASSKEY_COOKIE)];
    Ok((
        StatusCode::NO_CONTENT,
        AppendHeaders(cookies.map(|cookie| (SET_COOKIE, cookie))),
    ))
}

pub async fn start_reauthentication(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
) -> Result<impl IntoResponse, Problem> {
    let passkeys = offered(&state)?;
    started(
        REAUTHENTICATION_COOKIE,
        passkeys.start_reauthentication(actor.member).await?,
    )
}

pub async fn finish_reauthentication(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<PasskeyAnswer>,
) -> Result<impl IntoResponse, Problem> {
    let passkeys = offered(&state)?;
    let (session, _) = credentials(&headers).ok_or_else(Problem::unauthenticated)?;
    let browser = cookie_token(&headers, REAUTHENTICATION_COOKIE).ok_or(AppError::PasskeyRefused)?;
    passkeys
        .finish_reauthentication(actor.member, &session, &browser, &body.into_json())
        .await?;
    Ok((
        StatusCode::NO_CONTENT,
        [(SET_COOKIE, no_attempt(REAUTHENTICATION_COOKIE))],
    ))
}
