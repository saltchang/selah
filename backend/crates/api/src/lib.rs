mod access_log;
mod health;
mod security_headers;

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use application::readiness::DependencyProbe;
use axum::Router;
use axum::http::StatusCode;
use axum::routing::get;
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
}

pub struct WebClient {
    pub dir: PathBuf,
}

pub fn router(state: AppState, web: &WebClient, headers: &SecurityHeaders) -> Router {
    let index = ServeFile::new(web.dir.join("index.html"));
    Router::new()
        .route("/health/live", get(health::live))
        .route("/health/ready", get(health::ready))
        .with_state(Arc::new(state))
        .nest_service("/assets", ServeDir::new(web.dir.join("assets")))
        .fallback_service(ServeDir::new(&web.dir).fallback(index))
        .layer(
            ServiceBuilder::new()
                .layer(SetRequestIdLayer::x_request_id(MakeRequestUuid))
                .layer(PropagateRequestIdLayer::x_request_id())
                .layer(axum::middleware::from_fn_with_state(*headers, security_headers::apply))
                .layer(axum::middleware::from_fn(access_log::record))
                .layer(CatchPanicLayer::new())
                .layer(TimeoutLayer::with_status_code(
                    StatusCode::REQUEST_TIMEOUT,
                    REQUEST_TIMEOUT,
                ))
                .layer(RequestBodyLimitLayer::new(BODY_LIMIT_BYTES)),
        )
}
