use std::sync::Arc;

use application::identity;
use axum::extract::State;
use axum::http::header::SET_COOKIE;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{AppendHeaders, IntoResponse};
use axum::{Extension, Json};
use domain::identity::{RecoveryCode, SecondFactorCode};
use domain::shared::Actor;
use serde::{Deserialize, Serialize};

use crate::AppState;
use crate::identity::{credentials, no_pending_sign_in, pending_sign_in, session_cookie};
use crate::json::JsonBody;
use crate::problem::{FieldError, Problem};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SecondFactor {
    code: String,
}

impl SecondFactor {
    fn parse(&self) -> Result<SecondFactorCode, Problem> {
        SecondFactorCode::parse(&self.code).map_err(|_| Problem::validation(vec![FieldError::invalid("/code")]))
    }
}

#[derive(Serialize)]
pub struct FinishedSignIn {
    recovery_codes_left: u32,
}

#[derive(Serialize)]
pub struct TotpStatus {
    enabled: bool,
    recovery_codes_left: u32,
}

#[derive(Serialize)]
pub struct TotpEnrolment {
    secret: String,
    uri: String,
}

#[derive(Serialize)]
pub struct RecoveryCodes {
    codes: Vec<String>,
}

impl From<Vec<RecoveryCode>> for RecoveryCodes {
    fn from(codes: Vec<RecoveryCode>) -> Self {
        Self {
            codes: codes.iter().map(RecoveryCode::grouped).collect(),
        }
    }
}

pub async fn finish_sign_in(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<SecondFactor>,
) -> Result<impl IntoResponse, Problem> {
    let pending = pending_sign_in(&headers).ok_or_else(Problem::unauthenticated)?;
    let identity::FinishedSignIn {
        session,
        recovery_codes_left,
    } = state.totp.finish_sign_in(&pending, &body.parse()?).await?;
    let cookies = [session_cookie(&session), no_pending_sign_in()];
    Ok((
        AppendHeaders(cookies.map(|cookie| (SET_COOKIE, cookie))),
        Json(FinishedSignIn { recovery_codes_left }),
    ))
}

pub async fn status(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
) -> Result<Json<TotpStatus>, Problem> {
    let status = state.totp.status(actor.member).await?;
    Ok(Json(TotpStatus {
        enabled: status.enabled,
        recovery_codes_left: status.recovery_codes_left,
    }))
}

pub async fn enrol(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    headers: HeaderMap,
) -> Result<Json<TotpEnrolment>, Problem> {
    let (session, _) = credentials(&headers).ok_or_else(Problem::unauthenticated)?;
    let identity::Enrolment { secret, uri } = state.totp.enrol(actor.member, &session).await?;
    Ok(Json(TotpEnrolment { secret, uri }))
}

pub async fn activate(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<SecondFactor>,
) -> Result<Json<RecoveryCodes>, Problem> {
    let (session, _) = credentials(&headers).ok_or_else(Problem::unauthenticated)?;
    let codes = state.totp.activate(actor.member, &session, &body.parse()?).await?;
    Ok(Json(codes.into()))
}

pub async fn deactivate(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    JsonBody(body): JsonBody<SecondFactor>,
) -> Result<StatusCode, Problem> {
    state.totp.deactivate(actor.member, &body.parse()?).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn regenerate_recovery_codes(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    JsonBody(body): JsonBody<SecondFactor>,
) -> Result<Json<RecoveryCodes>, Problem> {
    let codes = state
        .totp
        .regenerate_recovery_codes(actor.member, &body.parse()?)
        .await?;
    Ok(Json(codes.into()))
}
