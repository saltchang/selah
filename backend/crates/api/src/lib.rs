mod access_log;
mod client_limit;
mod cross_site;
mod filter;
mod health;
mod identity;
mod json;
mod library;
mod link;
mod passkey;
mod person;
mod problem;
mod reauthentication;
mod recent;
mod request;
mod score_file;
mod search;
mod security_headers;
mod totp;
mod version;
mod web_client;

use std::net::IpAddr;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use application::clock::Clock;
use application::identity::membership::Membership;
use application::identity::passkey::Passkeys;
use application::identity::provider::ProviderSignIn;
use application::identity::{Identity, SignInLinks, Totp};
use application::library::MusicWorkRepository;
use application::library::link::WorkLinkRepository;
use application::library::person::PersonRepository;
use application::library::recent::RecentVersionRepository;
use application::library::score_file::{ScoreFileRepository, ScoreFileStore};
use application::library::version::VersionRepository;
use application::readiness::DependencyProbe;
use application::search::SearchRepository;
use axum::Router;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use axum::routing::{any, delete, get, post, put};
use client_limit::ClientLimit;
use domain::identity::MfaPolicy;
use identity::membership;
use tower::{Layer, ServiceBuilder};
use tower_http::catch_panic::CatchPanicLayer;
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer};
use tower_http::services::{ServeDir, ServeFile};
use tower_http::timeout::{RequestBodyTimeoutLayer, TimeoutLayer};

pub use security_headers::SecurityHeaders;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
/// A member who uploads at 200 KB per second sends a 50 MB score file in about 4 minutes.
const UPLOAD_TIMEOUT: Duration = Duration::from_mins(10);
const UPLOAD_IDLE_TIMEOUT: Duration = Duration::from_secs(30);
const BODY_LIMIT_BYTES: usize = 1024 * 1024;
const CLIENT_LIMIT: usize = 20;

pub struct AppState {
    pub probes: Vec<Arc<dyn DependencyProbe>>,
    pub music_works: Arc<dyn MusicWorkRepository>,
    pub versions: Arc<dyn VersionRepository>,
    pub people: Arc<dyn PersonRepository>,
    pub score_files: Arc<dyn ScoreFileRepository>,
    pub search: Arc<dyn SearchRepository>,
    pub links: Arc<dyn WorkLinkRepository>,
    pub recent_versions: Arc<dyn RecentVersionRepository>,
    pub score_store: Arc<dyn ScoreFileStore>,
    pub identity: Arc<Identity>,
    pub totp: Arc<Totp>,
    pub membership: Arc<Membership>,
    /// Signing in with Google, when the operator configured it.
    pub google: Option<Arc<ProviderSignIn>>,
    /// `None` when the deployment has no SMTP configuration, so it offers no sign-in link.
    pub sign_in_links: Option<Arc<SignInLinks>>,
    /// `None` when the server has no domain that a passkey can belong to.
    pub passkeys: Option<Arc<Passkeys>>,
    pub mfa: MfaPolicy,
    pub clock: Arc<dyn Clock>,
    /// The reverse proxies whose `X-Forwarded-For` names the client.
    pub trusted_proxies: Arc<[IpAddr]>,
}

pub fn router(state: AppState, web_dir: &Path, headers: &SecurityHeaders) -> Router {
    let index = ServeFile::new(web_dir.join("index.html"));
    let first_page = Arc::new(web_client::FirstPage::new(web_dir, &state));
    let state = Arc::new(state);
    let require_session = axum::middleware::from_fn_with_state(state.clone(), identity::require_session);
    let for_mfa_setup = axum::middleware::from_fn_with_state(state.clone(), identity::require_session_without_mfa);
    let per_client = |window| {
        let limit = ClientLimit::new(CLIENT_LIMIT, window, state.trusted_proxies.clone(), state.clock.clone());
        axum::middleware::from_fn_with_state(Arc::new(limit), client_limit::apply)
    };
    Router::new()
        .route("/", get(web_client::serve).with_state(first_page.clone()))
        .route("/app-sign-in", get(web_client::serve).with_state(first_page))
        .route("/health/live", get(health::live))
        .route("/health/ready", get(health::ready))
        .route("/api/v1/password-setup", post(identity::set_password))
        .route(
            "/api/v1/session",
            post(identity::sign_in)
                .route_layer(per_client(Duration::from_mins(1)))
                .delete(identity::sign_out),
        )
        .route("/api/v1/session/totp", post(totp::finish_sign_in))
        .route("/api/v1/session/passkey", post(passkey::finish_sign_in))
        .route(
            "/api/v1/sign-in/passkey",
            post(passkey::start_sign_in).route_layer(per_client(Duration::from_mins(1))),
        )
        .merge(
            totp_settings(&state)
                .merge(passkey_settings(&state))
                .merge(reauthentication(&state))
                .route_layer(for_mfa_setup),
        )
        .route("/api/v1/app-authorizations", post(identity::authorize_app))
        .route("/api/v1/app-sessions", post(identity::create_app_session))
        .route(
            "/api/v1/me",
            get(identity::current_member).route_layer(require_session.clone()),
        )
        .route("/api/v1/sign-in-providers", get(identity::providers))
        .route(
            "/api/v1/sign-in/google",
            get(identity::start_google).route_layer(per_client(Duration::from_mins(1))),
        )
        .route("/api/v1/sign-in/google/callback", get(identity::finish_google))
        .route("/api/v1/sign-in-methods", get(identity::sign_in_methods))
        .route(
            "/api/v1/sign-in-links",
            post(identity::request_sign_in_link).route_layer(per_client(Duration::from_hours(1))),
        )
        .route("/api/v1/sign-in-links/session", post(identity::sign_in_with_link))
        .merge(member_administration(&state).route_layer(require_session.clone()))
        .route(
            "/api/v1/held-invitation",
            post(membership::held).route_layer(per_client(Duration::from_mins(1))),
        )
        .route(
            "/api/v1/invitation-acceptances",
            post(membership::accept).route_layer(per_client(Duration::from_mins(1))),
        )
        .merge(music_library().route_layer(require_session.clone()))
        .route("/api", any(problem::not_found))
        .route("/api/", any(problem::not_found))
        .route("/api/{*path}", any(problem::not_found))
        .layer((RequestBodyLimitLayer::new(BODY_LIMIT_BYTES), timeout(REQUEST_TIMEOUT)))
        // Added after the body limit and the request timeout. The upload use case has the score file limit instead of
        // the body limit, and the upload timeouts instead of the request timeout.
        .route(
            "/api/v1/versions/{id}/score-files/{score_type}",
            put(score_file::upload).route_layer(require_session).layer((
                timeout(UPLOAD_TIMEOUT),
                RequestBodyTimeoutLayer::new(UPLOAD_IDLE_TIMEOUT),
            )),
        )
        .method_not_allowed_fallback(problem::method_not_allowed)
        .with_state(state)
        .nest_service(
            "/assets",
            timeout(REQUEST_TIMEOUT).layer(ServeDir::new(web_dir.join("assets")).precompressed_gzip()),
        )
        .fallback_service(timeout(REQUEST_TIMEOUT).layer(ServeDir::new(web_dir).fallback(index)))
        .layer(
            ServiceBuilder::new()
                .layer(SetRequestIdLayer::x_request_id(MakeRequestUuid))
                .layer(PropagateRequestIdLayer::x_request_id())
                .layer(axum::middleware::from_fn_with_state(*headers, security_headers::apply))
                .layer(axum::middleware::from_fn(access_log::record))
                .layer(axum::middleware::from_fn(problem::render))
                .layer(axum::middleware::from_fn(cross_site::refuse))
                .layer(CatchPanicLayer::custom(|_| {
                    tracing::error!("the request panicked");
                    problem::Problem::internal().into_response()
                })),
        )
}

/// Lets a request to `operations` through when the member verified their identity in the last 15 minutes.
fn sensitive(state: &Arc<AppState>, operations: Router<Arc<AppState>>) -> Router<Arc<AppState>> {
    operations.route_layer(axum::middleware::from_fn_with_state(
        state.clone(),
        reauthentication::require_recent,
    ))
}

/// How a signed-in member verifies their identity again.
fn reauthentication(state: &Arc<AppState>) -> Router<Arc<AppState>> {
    let recent = Router::new().route("/api/v1/recent-authentication", get(reauthentication::recent));
    Router::new()
        .route("/api/v1/reauthentication", get(reauthentication::methods))
        .route(
            "/api/v1/reauthentication/password",
            post(reauthentication::with_password),
        )
        .route(
            "/api/v1/reauthentication/passkey-challenge",
            post(passkey::start_reauthentication),
        )
        .route(
            "/api/v1/reauthentication/passkey",
            post(passkey::finish_reauthentication),
        )
        .route("/api/v1/reauthentication/app", post(reauthentication::with_app))
        .merge(sensitive(state, recent))
}

/// The TOTP operations of a signed-in member.
fn totp_settings(state: &Arc<AppState>) -> Router<Arc<AppState>> {
    let changes = Router::new()
        .route("/api/v1/totp/enrolment", post(totp::enrol))
        .route("/api/v1/totp/activation", post(totp::activate))
        .route("/api/v1/totp/deactivation", post(totp::deactivate))
        .route("/api/v1/totp/recovery-codes", post(totp::regenerate_recovery_codes));
    sensitive(state, changes).route("/api/v1/totp", get(totp::status))
}

/// The passkeys of a signed-in member.
fn passkey_settings(state: &Arc<AppState>) -> Router<Arc<AppState>> {
    let changes = Router::new()
        .route("/api/v1/passkeys", post(passkey::finish_registration))
        .route("/api/v1/passkeys/registration", post(passkey::start_registration))
        .route("/api/v1/passkeys/{id}", delete(passkey::remove));
    sensitive(state, changes).route("/api/v1/passkeys", get(passkey::list))
}

fn member_administration(state: &Arc<AppState>) -> Router<Arc<AppState>> {
    let changes = Router::new()
        .route("/api/v1/members/{id}/mfa-reset", post(membership::reset_mfa))
        .route("/api/v1/invitations/{id}/link", post(membership::create_link));
    sensitive(state, changes)
        .route("/api/v1/members", get(membership::members))
        .route(
            "/api/v1/invitations",
            get(membership::invitations).post(membership::invite),
        )
        .route("/api/v1/invitations/{id}/revocation", post(membership::revoke))
        .route("/api/v1/invitations/{id}/mail", post(membership::resend))
}

fn music_library() -> Router<Arc<AppState>> {
    Router::new()
        .route("/api/v1/music-works", get(library::list).post(library::create))
        .route(
            "/api/v1/music-works/{id}",
            get(library::get).patch(library::update).delete(library::remove),
        )
        .route(
            "/api/v1/music-works/{id}/versions",
            get(version::list).post(version::create),
        )
        .route("/api/v1/themes", get(link::themes))
        .route(
            "/api/v1/music-works/{id}/themes",
            get(link::work_themes).post(link::add_theme),
        )
        .route("/api/v1/music-works/{id}/themes/{theme_id}", delete(link::remove_theme))
        .route(
            "/api/v1/music-works/{id}/scripture-references",
            get(link::scripture_references).post(link::add_reference),
        )
        .route(
            "/api/v1/music-works/{id}/scripture-references/{reference_id}",
            delete(link::remove_reference),
        )
        .route(
            "/api/v1/music-works/{id}/related-works",
            get(link::related_works).post(link::relate),
        )
        .route(
            "/api/v1/music-works/{id}/related-works/{related_id}",
            delete(link::unrelate),
        )
        .route("/api/v1/music-works/{id}/credits", get(person::work_credits))
        .route(
            "/api/v1/music-works/{id}/credits/{role}/{person_id}",
            put(person::add_work_credit).delete(person::remove_work_credit),
        )
        .route(
            "/api/v1/versions/{id}",
            get(version::get).patch(version::update).delete(version::remove),
        )
        .route("/api/v1/recent-versions", get(recent::list))
        .route("/api/v1/recent-versions/{id}", put(recent::record))
        .route("/api/v1/versions/{id}/credits", get(person::version_credits))
        .route(
            "/api/v1/versions/{id}/credits/{role}/{person_id}",
            put(person::add_version_credit).delete(person::remove_version_credit),
        )
        .route("/api/v1/people", get(person::list).post(person::create))
        .route("/api/v1/people/{id}", get(person::get).patch(person::update))
        .route("/api/v1/people/{id}/credits", get(person::credits))
        .route("/api/v1/score-files/{id}/content", get(score_file::download))
        .route("/api/v1/search", get(search::search))
        .route("/api/v1/search/suggestions", get(search::suggest))
        .route("/api/v1/search/filters", get(search::filters))
}

fn timeout(limit: Duration) -> TimeoutLayer {
    TimeoutLayer::with_status_code(StatusCode::REQUEST_TIMEOUT, limit)
}
