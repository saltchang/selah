mod access_log;
mod health;
mod library;
mod problem;
mod security_headers;

use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use application::library::MusicWorkRepository;
use application::readiness::DependencyProbe;
use axum::Router;
use axum::http::StatusCode;
use axum::response::IntoResponse;
use axum::routing::{any, get};
use tower::ServiceBuilder;
use tower_http::catch_panic::CatchPanicLayer;
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer};
use tower_http::services::{ServeDir, ServeFile};
use tower_http::timeout::TimeoutLayer;

pub use security_headers::SecurityHeaders;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const BODY_LIMIT_BYTES: usize = 1024 * 1024;

pub struct AppState {
    pub probes: Vec<Arc<dyn DependencyProbe>>,
    pub music_works: Arc<dyn MusicWorkRepository>,
}

pub fn router(state: AppState, web_dir: &Path, headers: &SecurityHeaders) -> Router {
    let index = ServeFile::new(web_dir.join("index.html"));
    Router::new()
        .route("/health/live", get(health::live))
        .route("/health/ready", get(health::ready))
        .route("/api/v1/music-works", get(library::list))
        .route("/api", any(problem::not_found))
        .route("/api/", any(problem::not_found))
        .route("/api/{*path}", any(problem::not_found))
        .method_not_allowed_fallback(problem::method_not_allowed)
        .with_state(Arc::new(state))
        .nest_service("/assets", ServeDir::new(web_dir.join("assets")))
        .fallback_service(ServeDir::new(web_dir).fallback(index))
        .layer(
            ServiceBuilder::new()
                .layer(SetRequestIdLayer::x_request_id(MakeRequestUuid))
                .layer(PropagateRequestIdLayer::x_request_id())
                .layer(axum::middleware::from_fn_with_state(*headers, security_headers::apply))
                .layer(axum::middleware::from_fn(access_log::record))
                .layer(axum::middleware::from_fn(problem::render))
                .layer(CatchPanicLayer::custom(|_| {
                    tracing::error!("the request panicked");
                    problem::Problem::internal().into_response()
                }))
                .layer(TimeoutLayer::with_status_code(
                    StatusCode::REQUEST_TIMEOUT,
                    REQUEST_TIMEOUT,
                ))
                .layer(RequestBodyLimitLayer::new(BODY_LIMIT_BYTES)),
        )
}
