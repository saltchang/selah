#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]

use std::path::PathBuf;
use std::sync::Arc;

use api::{AppState, SecurityHeaders, router};
use application::error::PortFuture;
use application::library::MusicWorkRepository;
use application::readiness::{DependencyProbe, ProbeFuture};
use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use axum::response::Response;
use http_body_util::BodyExt;
use tower::ServiceExt;

const SECURITY_HEADERS: [&str; 10] = [
    "content-security-policy",
    "content-security-policy-report-only",
    "strict-transport-security",
    "x-content-type-options",
    "referrer-policy",
    "permissions-policy",
    "cross-origin-opener-policy",
    "cross-origin-resource-policy",
    "x-frame-options",
    "cache-control",
];

struct Fixed(bool);

impl DependencyProbe for Fixed {
    fn name(&self) -> &'static str {
        "database"
    }
    fn probe(&self) -> ProbeFuture<'_> {
        let passed = self.0;
        Box::pin(async move { passed })
    }
}

struct NoWorks;

impl MusicWorkRepository for NoWorks {
    fn list(
        &self,
        _after: Option<domain::shared::MusicWorkId>,
        _count: usize,
    ) -> PortFuture<'_, Vec<domain::library::MusicWorkSummary>> {
        Box::pin(async { Ok(Vec::new()) })
    }
}

fn web_dir() -> PathBuf {
    let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("api-web");
    std::fs::create_dir_all(dir.join("assets")).unwrap();
    std::fs::write(dir.join("index.html"), "<!doctype html><title>selah</title>").unwrap();
    std::fs::write(dir.join("assets/index-abc123.js"), "export {};").unwrap();
    dir
}

async fn get(path: &str, database_up: bool, headers: SecurityHeaders) -> Response {
    let state = AppState {
        probes: vec![Arc::new(Fixed(database_up))],
        music_works: Arc::new(NoWorks),
    };
    let app = router(state, &web_dir(), &headers);
    app.oneshot(Request::get(path).body(Body::empty()).unwrap())
        .await
        .unwrap()
}

async fn body_json(response: Response) -> serde_json::Value {
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    serde_json::from_slice(&bytes).unwrap()
}

fn header_value<'a>(response: &'a Response, name: &str) -> &'a str {
    response.headers().get(name).unwrap().to_str().unwrap()
}

#[tokio::test]
async fn every_response_has_the_security_headers() {
    for path in [
        "/",
        "/health/live",
        "/health/ready",
        "/songs/1",
        "/assets/index-abc123.js",
        "/assets/missing.js",
    ] {
        let response = get(path, false, SecurityHeaders::default()).await;
        for name in SECURITY_HEADERS {
            assert!(response.headers().contains_key(name), "{path} lacks {name}");
        }
    }
}

#[tokio::test]
async fn csp_matches_the_security_design() {
    let response = get("/", true, SecurityHeaders::default()).await;
    assert_eq!(
        header_value(&response, "content-security-policy"),
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    );
    assert_eq!(header_value(&response, "strict-transport-security"), "max-age=63072000");
}

#[tokio::test]
async fn hsts_includes_subdomains_when_configured() {
    let response = get(
        "/",
        true,
        SecurityHeaders {
            hsts_include_subdomains: true,
        },
    )
    .await;
    assert_eq!(
        header_value(&response, "strict-transport-security"),
        "max-age=63072000; includeSubDomains"
    );
}

#[tokio::test]
async fn cache_control_depends_on_the_resource() {
    let cases = [
        ("/assets/index-abc123.js", "public, max-age=31536000, immutable"),
        ("/assets/missing.js", "no-store"),
        ("/", "no-cache"),
        ("/songs/1", "no-cache"),
        ("/health/live", "no-store"),
    ];
    for (path, expected) in cases {
        let response = get(path, true, SecurityHeaders::default()).await;
        assert_eq!(header_value(&response, "cache-control"), expected, "{path}");
    }
}

#[tokio::test]
async fn client_routes_fall_back_to_the_web_client() {
    let response = get("/songs/1", true, SecurityHeaders::default()).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert!(header_value(&response, header::CONTENT_TYPE.as_str()).starts_with("text/html"));
}

#[tokio::test]
async fn a_missing_asset_is_not_found() {
    let response = get("/assets/missing.js", true, SecurityHeaders::default()).await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn liveness_is_ok_while_the_database_is_down() {
    let response = get("/health/live", false, SecurityHeaders::default()).await;
    assert_eq!(response.status(), StatusCode::OK);
}

#[tokio::test]
async fn readiness_is_ok_when_the_database_answers() {
    let response = get("/health/ready", true, SecurityHeaders::default()).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        body_json(response).await,
        serde_json::json!({ "checks": { "database": "pass" } })
    );
}

#[tokio::test]
async fn readiness_names_the_failed_check() {
    let response = get("/health/ready", false, SecurityHeaders::default()).await;
    assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(
        body_json(response).await,
        serde_json::json!({ "checks": { "database": "fail" } })
    );
}

#[tokio::test]
async fn every_response_has_a_request_id() {
    let response = get("/health/live", true, SecurityHeaders::default()).await;
    assert_ne!(header_value(&response, "x-request-id"), "");
}
