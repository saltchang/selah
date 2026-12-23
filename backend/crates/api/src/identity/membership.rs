use std::sync::Arc;

use application::page::Page;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::{Extension, Json};
use domain::identity::{DisplayName, Email, Invitation, Member, Password, Token};
use domain::shared::{Actor, InvitationId, MemberId, Role};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::AppState;
use crate::json::JsonBody;
use crate::problem::{FieldError, Problem};
use crate::request::{idempotency_key, page_request};

#[derive(Serialize)]
pub struct MemberPage {
    items: Vec<MemberItem>,
    next_cursor: Option<String>,
}

#[derive(Serialize)]
struct MemberItem {
    id: Uuid,
    display_name: Option<String>,
    email: Option<String>,
    role: &'static str,
    status: &'static str,
}

impl From<Member> for MemberItem {
    fn from(member: Member) -> Self {
        Self {
            id: member.id.as_uuid(),
            display_name: member.display_name.map(|name| name.as_str().to_owned()),
            email: member.email.map(|email| email.as_str().to_owned()),
            role: member.role.as_str(),
            status: "active",
        }
    }
}

#[derive(Serialize)]
pub struct InvitationPage {
    items: Vec<InvitationItem>,
    next_cursor: Option<String>,
}

#[derive(Serialize)]
pub struct InvitationItem {
    id: Uuid,
    email: String,
    role: &'static str,
    status: &'static str,
    #[serde(with = "time::serde::rfc3339")]
    expires_at: OffsetDateTime,
    mail: &'static str,
}

impl From<Invitation> for InvitationItem {
    fn from(invitation: Invitation) -> Self {
        Self {
            id: invitation.id.as_uuid(),
            email: invitation.email.as_str().to_owned(),
            role: invitation.role.as_str(),
            status: invitation.status.as_str(),
            expires_at: invitation.expires_at.into(),
            mail: invitation.mail.as_str(),
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewInvitation {
    email: String,
    role: String,
}

#[derive(Serialize)]
pub struct InvitationLink {
    token: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct InvitationToken {
    token: String,
}

#[derive(Serialize)]
pub struct HeldInvitation {
    email: String,
    status: &'static str,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct InvitationAcceptance {
    token: String,
    display_name: String,
    password: String,
}

pub async fn members(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Query(parameters): Query<Vec<(String, String)>>,
) -> Result<Json<MemberPage>, Problem> {
    let request = page_request(parameters, MemberId::new)?;
    let page = state.membership.members(&actor, request).await?;
    let next_cursor = next_cursor(&page, |member| member.id.as_uuid());
    let items = page.items.into_iter().map(MemberItem::from).collect();
    Ok(Json(MemberPage { items, next_cursor }))
}

pub async fn reset_mfa(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
) -> Result<StatusCode, Problem> {
    let member = Uuid::parse_str(&id).map_err(|_| Problem::not_found())?;
    state.membership.reset_mfa(&actor, MemberId::new(member)).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn invitations(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Query(parameters): Query<Vec<(String, String)>>,
) -> Result<Json<InvitationPage>, Problem> {
    let request = page_request(parameters, InvitationId::new)?;
    let page = state.membership.invitations(&actor, request).await?;
    let next_cursor = next_cursor(&page, |invitation| invitation.id.as_uuid());
    let items = page.items.into_iter().map(InvitationItem::from).collect();
    Ok(Json(InvitationPage { items, next_cursor }))
}

pub async fn invite(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    headers: HeaderMap,
    JsonBody(body): JsonBody<NewInvitation>,
) -> Result<impl IntoResponse, Problem> {
    let key = idempotency_key(&headers)?;
    let (email, role) = (Email::parse(&body.email), Role::parse(&body.role));
    let invalid = [("/email", email.is_err()), ("/role", role.is_none())];
    let (Ok(email), Some(role)) = (email, role) else {
        return Err(invalid_fields(invalid));
    };
    let invitation = state.membership.invite(&actor, &email, role, key.as_ref()).await?;
    Ok((StatusCode::CREATED, Json(InvitationItem::from(invitation))))
}

pub async fn revoke(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
) -> Result<StatusCode, Problem> {
    state.membership.revoke(&actor, invitation_id(&id)?).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn resend(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
) -> Result<StatusCode, Problem> {
    state.membership.resend(&actor, invitation_id(&id)?).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn create_link(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, Problem> {
    let link = state.membership.create_link(&actor, invitation_id(&id)?).await?;
    let token = link.expose().to_owned();
    Ok((StatusCode::CREATED, Json(InvitationLink { token })))
}

pub async fn held(
    State(state): State<Arc<AppState>>,
    JsonBody(body): JsonBody<InvitationToken>,
) -> Result<Json<HeldInvitation>, Problem> {
    let token = Token::parse(body.token).map_err(|_| invalid_fields([("/token", true)]))?;
    let invitation = state.membership.held(&token).await?;
    Ok(Json(HeldInvitation {
        email: invitation.email.as_str().to_owned(),
        status: invitation.status.as_str(),
    }))
}

pub async fn accept(
    State(state): State<Arc<AppState>>,
    JsonBody(body): JsonBody<InvitationAcceptance>,
) -> Result<StatusCode, Problem> {
    let token = Token::parse(body.token);
    let name = DisplayName::parse(&body.display_name);
    let password = Password::parse(body.password);
    let invalid = [
        ("/token", token.is_err()),
        ("/display_name", name.is_err()),
        ("/password", password.is_err()),
    ];
    let (Ok(token), Ok(name), Ok(password)) = (token, name, password) else {
        return Err(invalid_fields(invalid));
    };
    state.membership.accept(&token, &name, &password).await?;
    Ok(StatusCode::NO_CONTENT)
}

fn invitation_id(id: &str) -> Result<InvitationId, Problem> {
    Uuid::parse_str(id)
        .map(InvitationId::new)
        .map_err(|_| Problem::not_found())
}

fn next_cursor<T>(page: &Page<T>, id: impl Fn(&T) -> Uuid) -> Option<String> {
    let last = page.items.last().filter(|_| page.has_more)?;
    Some(id(last).to_string())
}

fn invalid_fields<const N: usize>(fields: [(&str, bool); N]) -> Problem {
    let invalid = fields.into_iter().filter(|(_, is_invalid)| *is_invalid);
    Problem::validation(invalid.map(|(pointer, _)| FieldError::invalid(pointer)).collect())
}
