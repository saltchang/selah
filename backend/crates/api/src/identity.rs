pub mod membership;

use std::sync::Arc;

use application::error::AppError;
use application::identity::{self, FirstFactor};
use axum::extract::{Query, Request, State};
use axum::http::header::{AUTHORIZATION, COOKIE, LOCATION, SET_COOKIE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::middleware::Next;
use axum::response::{AppendHeaders, IntoResponse, Response};
use axum::{Extension, Json};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use domain::identity::{
    Client, CodeChallenge, CodeVerifier, Email, IdentityError, MfaPolicy, PENDING_SIGN_IN_LIFETIME, Password,
    SESSION_ABSOLUTE_TIMEOUT, SIGN_IN_ATTEMPT_LIFETIME, Token,
};
use domain::shared::Actor;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::AppState;
use crate::json::JsonBody;
use crate::problem::{FieldError, Problem};

const SESSION_COOKIE: &str = "__Host-selah_session";
const SELAH_VERSION: &str = "selah-version";
const SIGN_IN_COOKIE: &str = "__Host-selah_sign_in";
const ATTEMPT_COOKIE: &str = "__Host-selah_sign_in_attempt";
const APP_SIGN_IN_COOKIE: &str = "__Host-selah_app_sign_in";
const PENDING_SIGN_IN_COOKIE: &str = "__Host-selah_pending_sign_in";
const SIGNED_IN: &str = "/";
const SIGN_IN_FAILED: &str = "/sign-in-failed";
const SIGN_IN_WITH_PASSKEY: &str = "/sign-in-failed#passkey-required";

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

impl AppSessionRequest {
    pub(crate) fn parse(self) -> Result<(Token, CodeVerifier), Problem> {
        fields(
            ("/code", Token::parse(self.code)),
            ("/code_verifier", CodeVerifier::parse(self.code_verifier)),
        )
    }
}

#[derive(Serialize)]
pub struct AppSession {
    token: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignInLinkRequest {
    email: String,
    app_sign_in: Option<AppSignInRequest>,
}

/// What the Tauri App asks for when it opens `/app-sign-in`. A sign-in with Google or with a sign-in link carries it
/// in a cookie, so the browser comes back to `/app-sign-in` after the sign-in.
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct AppSignInRequest {
    code_challenge: String,
    state: String,
}

impl AppSignInRequest {
    fn valid(self) -> Option<Self> {
        let state = (1..=64).contains(&self.state.len())
            && self
                .state
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_');
        (state && code_challenge(&self.code_challenge).is_some()).then_some(self)
    }

    fn of(headers: &HeaderMap) -> Option<Self> {
        let (code_challenge, state) = cookie_values(headers, APP_SIGN_IN_COOKIE).next()?.split_once('.')?;
        Self {
            code_challenge: code_challenge.to_owned(),
            state: state.to_owned(),
        }
        .valid()
    }

    /// The cookie that carries this request through the sign-in, or the removal of that cookie.
    fn cookie(request: Option<&Self>) -> String {
        request.map_or_else(
            || cookie(APP_SIGN_IN_COOKIE, "", 0),
            |request| {
                let value = format!("{}.{}", request.code_challenge, request.state);
                cookie(APP_SIGN_IN_COOKIE, &value, SIGN_IN_ATTEMPT_LIFETIME.as_secs())
            },
        )
    }

    fn page(&self) -> String {
        format!(
            "/app-sign-in#code_challenge={}&state={}",
            self.code_challenge, self.state
        )
    }
}

/// The page that the browser goes to after the first factor.
fn page_after(app: Option<&AppSignInRequest>, next: FirstFactor) -> String {
    match (app, next) {
        (None, FirstFactor::SignedIn) => SIGNED_IN.to_owned(),
        (None, FirstFactor::NeedsCode) => format!("{SIGNED_IN}#totp"),
        (Some(app), FirstFactor::SignedIn) => app.page(),
        (Some(app), FirstFactor::NeedsCode) => format!("{}&totp", app.page()),
    }
}

#[derive(Serialize)]
struct PendingSignIn {
    #[serde(skip_serializing_if = "Option::is_none")]
    app_sign_in: Option<AppSignInRequest>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignInLinkUse {
    token: String,
}

#[derive(Serialize)]
pub struct SignInMethods {
    sign_in_link: bool,
    passkey: bool,
}

/// Both values, or a validation problem that lists each invalid field.
pub(crate) fn fields<A, B>(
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
pub(crate) fn cookie(name: &str, value: &str, max_age_seconds: u64) -> String {
    format!("{name}={value}; Path=/; Max-Age={max_age_seconds}; Secure; HttpOnly; SameSite=Lax")
}

pub(crate) fn session_cookie(session: &Token) -> String {
    cookie(SESSION_COOKIE, session.expose(), SESSION_ABSOLUTE_TIMEOUT.as_secs())
}

/// The cookie of the session, or of the sign-in that waits for a TOTP code.
fn sign_in_cookie(sign_in: &identity::SignIn) -> String {
    match sign_in.next {
        FirstFactor::SignedIn => session_cookie(&sign_in.token),
        FirstFactor::NeedsCode => cookie(
            PENDING_SIGN_IN_COOKIE,
            sign_in.token.expose(),
            PENDING_SIGN_IN_LIFETIME.as_secs(),
        ),
    }
}

pub(crate) fn pending_sign_in(headers: &HeaderMap) -> Option<Token> {
    cookie_token(headers, PENDING_SIGN_IN_COOKIE)
}

pub(crate) fn no_pending_sign_in() -> String {
    cookie(PENDING_SIGN_IN_COOKIE, "", 0)
}

fn session_token(headers: &HeaderMap) -> Option<Token> {
    cookie_token(headers, SESSION_COOKIE)
}

pub(crate) fn has_session_cookie(headers: &HeaderMap) -> bool {
    session_token(headers).is_some()
}

pub(crate) fn cookie_token(headers: &HeaderMap, cookie: &str) -> Option<Token> {
    cookie_values(headers, cookie).find_map(|value| Token::parse(value.to_owned()).ok())
}

fn cookie_values<'a>(headers: &'a HeaderMap, cookie: &str) -> impl Iterator<Item = &'a str> {
    headers
        .get_all(COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .filter(move |(name, _)| *name == cookie)
        .map(|(_, value)| value)
}

/// The bearer token of an App session, or else the cookie of a web session (docs/architecture/security.md#tauri-app
/// rule 5).
pub(crate) fn credentials(headers: &HeaderMap) -> Option<(Token, Client)> {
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
    if !matches!(error, AppError::Unauthenticated | AppError::PasskeyRequired) {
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
    let sign_in = state.identity.sign_in(&email, &password).await?;
    let status = match sign_in.next {
        FirstFactor::SignedIn => StatusCode::NO_CONTENT,
        FirstFactor::NeedsCode => StatusCode::ACCEPTED,
    };
    Ok((status, [(SET_COOKIE, sign_in_cookie(&sign_in))]))
}

pub async fn sign_out(State(state): State<Arc<AppState>>, headers: HeaderMap) -> Result<impl IntoResponse, Problem> {
    let (session, client) = credentials(&headers).ok_or_else(Problem::unauthenticated)?;
    state.identity.sign_out(&session, client).await?;
    Ok((StatusCode::NO_CONTENT, [(SET_COOKIE, cookie(SESSION_COOKIE, "", 0))]))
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
    let (code, verifier) = body.parse()?;
    let session = state.identity.start_app_session(&code, &verifier).await?;
    let token = session.expose().to_owned();
    Ok((StatusCode::CREATED, Json(AppSession { token })))
}

pub async fn providers(State(state): State<Arc<AppState>>) -> Json<SignInProviders> {
    let items = state.google.iter().map(|google| google.provider().as_str()).collect();
    Json(SignInProviders { items })
}

/// Reads the optional `code_challenge` and `state` of the App sign-in request that the browser carries.
pub async fn start_google(State(state): State<Arc<AppState>>, Query(query): Query<Vec<(String, String)>>) -> Response {
    let parameter = |name: &str| {
        query
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.clone())
    };
    let app = match (parameter("code_challenge"), parameter("state")) {
        (None, None) => None,
        (code_challenge, state) => {
            let request = AppSignInRequest {
                code_challenge: code_challenge.unwrap_or_default(),
                state: state.unwrap_or_default(),
            };
            let Some(request) = request.valid() else {
                return redirect(SIGN_IN_FAILED, []);
            };
            Some(request)
        }
    };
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
            redirect(&started.url, [attempt, AppSignInRequest::cookie(app.as_ref())])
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
    let clear = [cookie(SIGN_IN_COOKIE, "", 0), AppSignInRequest::cookie(None)];
    match result {
        Ok(sign_in) => {
            let [attempt, app_cookie] = clear;
            let page = page_after(AppSignInRequest::of(&headers).as_ref(), sign_in.next);
            redirect(&page, [attempt, app_cookie, sign_in_cookie(&sign_in)])
        }
        Err(error) => {
            log_provider_failure(&error);
            let page = match error {
                AppError::PasskeyRequired => SIGN_IN_WITH_PASSKEY,
                _ => SIGN_IN_FAILED,
            };
            redirect(page, clear)
        }
    }
}

pub async fn sign_in_methods(State(state): State<Arc<AppState>>) -> Json<SignInMethods> {
    Json(SignInMethods {
        sign_in_link: state.sign_in_links.is_some(),
        passkey: state.passkeys.is_some(),
    })
}

pub async fn request_sign_in_link(
    State(state): State<Arc<AppState>>,
    JsonBody(body): JsonBody<SignInLinkRequest>,
) -> Result<impl IntoResponse, Problem> {
    let links = state.sign_in_links.as_ref().ok_or_else(Problem::not_found)?;
    let email = Email::parse(&body.email);
    let app = body.app_sign_in.map(AppSignInRequest::valid);
    let invalid: Vec<_> = [
        email.is_err().then_some("/email"),
        matches!(app, Some(None)).then_some("/app_sign_in"),
    ]
    .into_iter()
    .flatten()
    .map(FieldError::invalid)
    .collect();
    let (Ok(email), true) = (email, invalid.is_empty()) else {
        return Err(Problem::validation(invalid));
    };
    let attempt = links.request(&email).await?;
    let cookie = cookie(ATTEMPT_COOKIE, attempt.expose(), SIGN_IN_ATTEMPT_LIFETIME.as_secs());
    let app_cookie = AppSignInRequest::cookie(app.flatten().as_ref());
    Ok((
        StatusCode::ACCEPTED,
        AppendHeaders([(SET_COOKIE, cookie), (SET_COOKIE, app_cookie)]),
    ))
}

pub async fn sign_in_with_link(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<SignInLinkUse>,
) -> Result<impl IntoResponse, Problem> {
    let links = state.sign_in_links.as_ref().ok_or_else(Problem::not_found)?;
    let link = Token::parse(body.token).map_err(|_| Problem::validation(vec![FieldError::invalid("/token")]))?;
    let attempt = cookie_token(&headers, ATTEMPT_COOKIE).ok_or_else(Problem::not_found)?;
    let sign_in = links.sign_in(&attempt, &link).await?;
    let cookies = AppendHeaders([
        (SET_COOKIE, sign_in_cookie(&sign_in)),
        (SET_COOKIE, cookie(ATTEMPT_COOKIE, "", 0)),
        (SET_COOKIE, AppSignInRequest::cookie(None)),
    ]);
    Ok(match (sign_in.next, AppSignInRequest::of(&headers)) {
        (FirstFactor::NeedsCode, app_sign_in) => {
            (StatusCode::ACCEPTED, cookies, Json(PendingSignIn { app_sign_in })).into_response()
        }
        (FirstFactor::SignedIn, Some(app)) => (StatusCode::OK, cookies, Json(app)).into_response(),
        (FirstFactor::SignedIn, None) => (StatusCode::NO_CONTENT, cookies).into_response(),
    })
}

#[derive(Serialize)]
pub struct CurrentMember {
    id: Uuid,
    role: &'static str,
    mfa_required: bool,
}

pub async fn current_member(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
) -> Json<CurrentMember> {
    Json(CurrentMember {
        id: actor.member.as_uuid(),
        role: actor.role.as_str(),
        mfa_required: state.mfa == MfaPolicy::Required,
    })
}

/// Lets the request through when it holds a valid session of a member who needs to set up no MFA.
pub async fn require_session(
    State(state): State<Arc<AppState>>,
    request: Request,
    next: Next,
) -> Result<Response, Problem> {
    let (session, client) = credentials(request.headers()).ok_or_else(Problem::unauthenticated)?;
    let actor = state.identity.authenticate(&session, client).await?;
    Ok(run_as(actor, request, next).await)
}

/// As `require_session`, but also for a member who must set up MFA first.
pub async fn require_session_without_mfa(
    State(state): State<Arc<AppState>>,
    request: Request,
    next: Next,
) -> Result<Response, Problem> {
    let (session, client) = credentials(request.headers()).ok_or_else(Problem::unauthenticated)?;
    let actor = state.identity.authenticate_without_mfa(&session, client).await?;
    Ok(run_as(actor, request, next).await)
}

/// Runs the request with the `Actor` as an extension, and adds the server's release as `Selah-Version` to the response
/// (docs/architecture/architecture.md#版本策略 rule 6).
async fn run_as(actor: Actor, mut request: Request, next: Next) -> Response {
    request.extensions_mut().insert(actor);
    let mut response = next.run(request).await;
    response
        .headers_mut()
        .insert(SELAH_VERSION, HeaderValue::from_static(env!("CARGO_PKG_VERSION")));
    response
}
