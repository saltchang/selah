use std::sync::Arc;

use axum::extract::{Request, State};
use axum::http::header::{COOKIE, SET_COOKIE};
use axum::http::{HeaderMap, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use domain::identity::{Email, IdentityError, Password, SESSION_ABSOLUTE_TIMEOUT, Token};
use serde::Deserialize;

use crate::AppState;
use crate::json::JsonBody;
use crate::problem::{FieldError, Problem};

const SESSION_COOKIE: &str = "__Host-selah_session";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PasswordSetup {
    token: String,
    password: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignIn {
    email: String,
    password: String,
}

/// Both values, or a validation problem that lists each invalid field.
fn fields<A, B>(
    first: (&str, Result<A, IdentityError>),
    second: (&str, Result<B, IdentityError>),
) -> Result<(A, B), Problem> {
    match (first.1, second.1) {
        (Ok(a), Ok(b)) => Ok((a, b)),
        (a, b) => Err(Problem::validation(
            [a.err().map(|_| first.0), b.err().map(|_| second.0)]
                .into_iter()
                .flatten()
                .map(FieldError::invalid)
                .collect(),
        )),
    }
}

/// The value of `Set-Cookie`, with the attributes of docs/architecture/security.md#web-client.
fn session_cookie(value: &str, max_age_seconds: u64) -> String {
    format!("{SESSION_COOKIE}={value}; Path=/; Max-Age={max_age_seconds}; Secure; HttpOnly; SameSite=Lax")
}

fn session_token(headers: &HeaderMap) -> Option<Token> {
    headers
        .get_all(COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .filter(|(name, _)| *name == SESSION_COOKIE)
        .find_map(|(_, value)| Token::parse(value.to_owned()).ok())
}

pub async fn set_password(
    State(state): State<Arc<AppState>>,
    JsonBody(body): JsonBody<PasswordSetup>,
) -> Result<StatusCode, Problem> {
    let (token, password) = fields(
        ("/token", Token::parse(body.token)),
        ("/password", Password::parse(body.password)),
    )?;
    state.identity.set_password(&token, &password).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn sign_in(
    State(state): State<Arc<AppState>>,
    JsonBody(body): JsonBody<SignIn>,
) -> Result<impl IntoResponse, Problem> {
    let (email, password) = fields(
        ("/email", Email::parse(&body.email)),
        ("/password", Password::parse(body.password)),
    )?;
    let session = state.identity.sign_in(&email, &password).await?;
    let cookie = session_cookie(session.expose(), SESSION_ABSOLUTE_TIMEOUT.as_secs());
    Ok((StatusCode::NO_CONTENT, [(SET_COOKIE, cookie)]))
}

pub async fn sign_out(State(state): State<Arc<AppState>>, headers: HeaderMap) -> Result<impl IntoResponse, Problem> {
    let session = session_token(&headers).ok_or_else(Problem::unauthenticated)?;
    state.identity.sign_out(&session).await?;
    Ok((StatusCode::NO_CONTENT, [(SET_COOKIE, session_cookie("", 0))]))
}

/// Lets the request through when its cookie holds a valid session, with the session's `Actor` as an extension.
pub async fn require_session(
    State(state): State<Arc<AppState>>,
    mut request: Request,
    next: Next,
) -> Result<Response, Problem> {
    let session = session_token(request.headers()).ok_or_else(Problem::unauthenticated)?;
    let actor = state.identity.authenticate(&session).await?;
    request.extensions_mut().insert(actor);
    Ok(next.run(request).await)
}
