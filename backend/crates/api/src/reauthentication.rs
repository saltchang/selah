use std::sync::Arc;

use axum::extract::{Request, State};
use axum::http::{HeaderMap, StatusCode};
use axum::middleware::Next;
use axum::response::Response;
use axum::{Extension, Json};
use domain::identity::{Password, SecondFactorCode};
use domain::shared::Actor;
use serde::{Deserialize, Serialize};

use crate::AppState;
use crate::identity::{AppSessionRequest, credentials, fields};
use crate::json::JsonBody;
use crate::problem::Problem;

#[derive(Serialize)]
pub struct Methods {
    passkey: bool,
    password: bool,
    code: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PasswordAndCode {
    password: String,
    code: Option<String>,
}

impl PasswordAndCode {
    fn parse(self) -> Result<(Password, Option<SecondFactorCode>), Problem> {
        let code = self.code.as_deref().map(SecondFactorCode::parse).transpose();
        fields(("/password", Password::parse(self.password)), ("/code", code))
    }
}

/// Runs inside the session layer, so a request without a session gets `401` first.
pub async fn require_recent(
    State(state): State<Arc<AppState>>,
    request: Request,
    next: Next,
) -> Result<Response, Problem> {
    let (session, _) = credentials(request.headers()).ok_or_else(Problem::unauthenticated)?;
    state.identity.require_recent_authentication(&session).await?;
    Ok(next.run(request).await)
}

pub async fn recent() -> StatusCode {
    StatusCode::NO_CONTENT
}

pub async fn methods(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
) -> Result<Json<Methods>, Problem> {
    let methods = state.identity.verification_methods(actor.member).await?;
    Ok(Json(Methods {
        passkey: methods.has_passkey && state.passkeys.is_some(),
        password: methods.password_hash.is_some(),
        code: methods.needs_code,
    }))
}

pub async fn with_password(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<PasswordAndCode>,
) -> Result<StatusCode, Problem> {
    let (session, _) = credentials(&headers).ok_or_else(Problem::unauthenticated)?;
    let (password, code) = body.parse()?;
    state
        .identity
        .reauthenticate(actor.member, &session, &password, code.as_ref(), &state.totp)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn with_app(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<AppSessionRequest>,
) -> Result<StatusCode, Problem> {
    let (session, _) = credentials(&headers).ok_or_else(Problem::unauthenticated)?;
    let (code, verifier) = body.parse()?;
    state
        .identity
        .reauthenticate_app(actor.member, &session, &code, &verifier)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}
