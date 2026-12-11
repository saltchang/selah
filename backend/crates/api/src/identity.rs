use std::sync::Arc;

use application::error::AppError;
use axum::Json;
use axum::extract::{Query, Request, State};
use axum::http::header::{AUTHORIZATION, COOKIE, LOCATION, SET_COOKIE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::middleware::Next;
use axum::response::{AppendHeaders, IntoResponse, Response};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use domain::identity::{
    Client, CodeChallenge, CodeVerifier, Email, IdentityError, Password, SESSION_ABSOLUTE_TIMEOUT,
    SIGN_IN_ATTEMPT_LIFETIME, Token,
};
use serde::{Deserialize, Serialize};

use crate::AppState;
use crate::json::JsonBody;
use crate::problem::{FieldError, Problem};

const SESSION_COOKIE: &str = "__Host-selah_session";
const SELAH_VERSION: &str = "selah-version";
const SIGN_IN_COOKIE: &str = "__Host-selah_sign_in";
const ATTEMPT_COOKIE: &str = "__Host-selah_sign_in_attempt";
const SIGNED_IN: &str = "/";
const SIGN_IN_FAILED: &str = "/sign-in-failed";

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

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AppAuthorizationRequest {
    code_challenge: String,
}

#[derive(Serialize)]
pub struct AppAuthorization {
    code: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AppSessionRequest {
    code: String,
    code_verifier: String,
}

#[derive(Serialize)]
pub struct AppSession {
    token: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignInLinkRequest {
    email: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignInLinkUse {
    token: String,
}

#[derive(Serialize)]
pub struct SignInMethods {
    sign_in_link: bool,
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

#[derive(Serialize)]
pub struct SignInProviders {
    items: Vec<&'static str>,
}

/// The value of `Set-Cookie`, with the attributes of docs/architecture/security.md#web-client.
fn cookie(name: &str, value: &str, max_age_seconds: u64) -> String {
    format!("{name}={value}; Path=/; Max-Age={max_age_seconds}; Secure; HttpOnly; SameSite=Lax")
}

fn session_cookie(value: &str, max_age_seconds: u64) -> String {
    cookie(SESSION_COOKIE, value, max_age_seconds)
}

fn session_token(headers: &HeaderMap) -> Option<Token> {
    cookie_token(headers, SESSION_COOKIE)
}

fn cookie_token(headers: &HeaderMap, cookie: &str) -> Option<Token> {
    headers
        .get_all(COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .filter(|(name, _)| *name == cookie)
        .find_map(|(_, value)| Token::parse(value.to_owned()).ok())
}

/// The bearer token of an App session, or else the cookie of a web session (docs/architecture/security.md#tauri-app
/// rule 5).
fn credentials(headers: &HeaderMap) -> Option<(Token, Client)> {
    let Some(authorization) = headers.get(AUTHORIZATION) else {
        return session_token(headers).map(|token| (token, Client::Web));
    };
    let token = authorization.to_str().ok()?.strip_prefix("Bearer ")?;
    Token::parse(token.to_owned()).ok().map(|token| (token, Client::App))
}

/// The SHA-256 hash in a base64url `S256` code challenge.
fn code_challenge(raw: &str) -> Option<CodeChallenge> {
    let bytes = URL_SAFE_NO_PAD.decode(raw).ok()?;
    bytes.try_into().ok().map(CodeChallenge)
}

fn redirect<const N: usize>(location: &str, cookies: [String; N]) -> Response {
    (
        StatusCode::SEE_OTHER,
        [(LOCATION, location.to_owned())],
        AppendHeaders(cookies.map(|cookie| (SET_COOKIE, cookie))),
    )
        .into_response()
}

/// Logs a failure that is not the member's doing, such as an unreachable provider.
fn log_provider_failure(error: &AppError) {
    if *error != AppError::Unauthenticated {
        tracing::warn!(?error, "signing in with Google failed");
    }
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

pub async fn authorize_app(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<AppAuthorizationRequest>,
) -> Result<impl IntoResponse, Problem> {
    let session = session_token(&headers).ok_or_else(Problem::unauthenticated)?;
    let challenge = code_challenge(&body.code_challenge)
        .ok_or_else(|| Problem::validation(vec![FieldError::invalid("/code_challenge")]))?;
    let code = state.identity.authorize_app(&session, challenge).await?;
    let code = code.expose().to_owned();
    Ok((StatusCode::CREATED, Json(AppAuthorization { code })))
}

pub async fn create_app_session(
    State(state): State<Arc<AppState>>,
    JsonBody(body): JsonBody<AppSessionRequest>,
) -> Result<impl IntoResponse, Problem> {
    let (code, verifier) = fields(
        ("/code", Token::parse(body.code)),
        ("/code_verifier", CodeVerifier::parse(body.code_verifier)),
    )?;
    let session = state.identity.start_app_session(&code, &verifier).await?;
    let token = session.expose().to_owned();
    Ok((StatusCode::CREATED, Json(AppSession { token })))
}

pub async fn providers(State(state): State<Arc<AppState>>) -> Json<SignInProviders> {
    let items = state.google.iter().map(|google| google.provider().as_str()).collect();
    Json(SignInProviders { items })
}

pub async fn start_google(State(state): State<Arc<AppState>>) -> Response {
    let Some(google) = &state.google else {
        return redirect(SIGN_IN_FAILED, []);
    };
    match google.start().await {
        Ok(started) => {
            let attempt = cookie(
                SIGN_IN_COOKIE,
                started.browser.expose(),
                SIGN_IN_ATTEMPT_LIFETIME.as_secs(),
            );
            redirect(&started.url, [attempt])
        }
        Err(error) => {
            log_provider_failure(&error);
            redirect(SIGN_IN_FAILED, [])
        }
    }
}

/// Reads the first `code` and `state`, and ignores the other parameters that Google adds, such as `scope`.
pub async fn finish_google(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Query(query): Query<Vec<(String, String)>>,
) -> Response {
    let parameter = |name: &str| {
        query
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
    };
    let browser = cookie_token(&headers, SIGN_IN_COOKIE);
    let result = match (&state.google, parameter("code"), parameter("state")) {
        (Some(google), Some(code), Some(attempt_state)) => google.finish(browser.as_ref(), attempt_state, code).await,
        _ => Err(AppError::Unauthenticated),
    };
    let clear = cookie(SIGN_IN_COOKIE, "", 0);
    match result {
        Ok(session) => {
            let session = session_cookie(session.expose(), SESSION_ABSOLUTE_TIMEOUT.as_secs());
            redirect(SIGNED_IN, [clear, session])
        }
        Err(error) => {
            log_provider_failure(&error);
            redirect(SIGN_IN_FAILED, [clear])
        }
    }
}

pub async fn sign_in_methods(State(state): State<Arc<AppState>>) -> Json<SignInMethods> {
    Json(SignInMethods {
        sign_in_link: state.sign_in_links.is_some(),
    })
}

pub async fn request_sign_in_link(
    State(state): State<Arc<AppState>>,
    JsonBody(body): JsonBody<SignInLinkRequest>,
) -> Result<impl IntoResponse, Problem> {
    let links = state.sign_in_links.as_ref().ok_or_else(Problem::not_found)?;
    let email = Email::parse(&body.email).map_err(|_| Problem::validation(vec![FieldError::invalid("/email")]))?;
    let attempt = links.request(&email).await?;
    let cookie = cookie(ATTEMPT_COOKIE, attempt.expose(), SIGN_IN_ATTEMPT_LIFETIME.as_secs());
    Ok((StatusCode::ACCEPTED, [(SET_COOKIE, cookie)]))
}

pub async fn sign_in_with_link(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<SignInLinkUse>,
) -> Result<impl IntoResponse, Problem> {
    let links = state.sign_in_links.as_ref().ok_or_else(Problem::not_found)?;
    let link = Token::parse(body.token).map_err(|_| Problem::validation(vec![FieldError::invalid("/token")]))?;
    let attempt = cookie_token(&headers, ATTEMPT_COOKIE).ok_or_else(Problem::not_found)?;
    let session = links.sign_in(&attempt, &link).await?;
    let cookies = AppendHeaders([
        (
            SET_COOKIE,
            session_cookie(session.expose(), SESSION_ABSOLUTE_TIMEOUT.as_secs()),
        ),
        (SET_COOKIE, cookie(ATTEMPT_COOKIE, "", 0)),
    ]);
    Ok((StatusCode::NO_CONTENT, cookies))
}

/// Lets the request through when it holds a valid session, with the session's `Actor` as an extension, and adds the
/// server's release as `Selah-Version` to the response (docs/architecture/architecture.md#版本策略 rule 6).
pub async fn require_session(
    State(state): State<Arc<AppState>>,
    mut request: Request,
    next: Next,
) -> Result<Response, Problem> {
    let (session, client) = credentials(request.headers()).ok_or_else(Problem::unauthenticated)?;
    let actor = state.identity.authenticate(&session, client).await?;
    request.extensions_mut().insert(actor);
    let mut response = next.run(request).await;
    response
        .headers_mut()
        .insert(SELAH_VERSION, HeaderValue::from_static(env!("CARGO_PKG_VERSION")));
    Ok(response)
}
