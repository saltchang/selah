#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]

mod common;

use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};

use api::{AppState, SecurityHeaders, router};
use application::error::PortFuture;
use application::library::MusicWorkRepository;
use application::readiness::{DependencyProbe, ProbeFuture};
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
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

/// A web client directory of its own for each call: tests that run at the same time rewrite no shared file.
fn web_dir() -> PathBuf {
    static CALLS: AtomicUsize = AtomicUsize::new(0);
    let name = format!(
        "api-web-{}-{}",
        std::process::id(),
        CALLS.fetch_add(1, Ordering::Relaxed)
    );
    let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(name);
    std::fs::create_dir_all(dir.join("assets")).unwrap();
    std::fs::write(dir.join("index.html"), "<!doctype html><title>selah</title>").unwrap();
    std::fs::write(dir.join("assets/index-abc123.js"), "export {};").unwrap();
    std::fs::write(dir.join("assets/index-abc123.js.gz"), "gzip of the script").unwrap();
    dir
}

async fn get(path: &str, database_up: bool, headers: SecurityHeaders) -> Response {
    send(Method::GET, path, database_up, headers).await
}

/// The state of an API server, and the `Cookie` header of a signed-in member.
async fn signed_in(
    probes: Vec<Arc<dyn DependencyProbe>>,
    music_works: Arc<dyn MusicWorkRepository>,
) -> (AppState, String) {
    let identity = common::identity(&Arc::default());
    let cookie = common::session_cookie(&identity).await;
    let state = AppState {
        probes,
        music_works,
        identity,
    };
    (state, cookie)
}

async fn send(method: Method, path: &str, database_up: bool, headers: SecurityHeaders) -> Response {
    let (state, cookie) = signed_in(vec![Arc::new(Fixed(database_up))], Arc::new(NoWorks)).await;
    let app = router(state, &web_dir(), &headers);
    let request = Request::builder()
        .method(method)
        .uri(path)
        .header(header::COOKIE, cookie);
    app.oneshot(request.body(Body::empty()).unwrap()).await.unwrap()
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
async fn an_asset_is_served_from_its_gzip_file_when_the_client_accepts_gzip() {
    let (state, _) = signed_in(vec![], Arc::new(NoWorks)).await;
    let app = router(state, &web_dir(), &SecurityHeaders::default());
    let request = Request::get("/assets/index-abc123.js").header(header::ACCEPT_ENCODING, "gzip");
    let response = app.oneshot(request.body(Body::empty()).unwrap()).await.unwrap();
    assert_eq!(header_value(&response, header::CONTENT_ENCODING.as_str()), "gzip");
    assert!(header_value(&response, header::CONTENT_TYPE.as_str()).contains("javascript"));
    let body = response.into_body().collect().await.unwrap().to_bytes();
    assert_eq!(&body[..], b"gzip of the script");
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

#[tokio::test]
async fn an_unsupported_method_is_a_problem() {
    for path in ["/api/v1/music-works", "/health/live"] {
        let response = send(Method::POST, path, true, SecurityHeaders::default()).await;
        assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED, "{path}");
        assert_eq!(header_value(&response, "content-type"), "application/problem+json");
        assert_eq!(header_value(&response, "allow"), "GET,HEAD");
        assert_eq!(body_json(response).await["type"], "/problems/method-not-allowed");
    }
}

#[tokio::test]
async fn a_repeated_query_parameter_is_invalid() {
    let path = "/api/v1/music-works?limit=1&limit=2";
    let response = get(path, true, SecurityHeaders::default()).await;
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        body_json(response).await["errors"],
        serde_json::json!([{ "pointer": "/limit", "code": "duplicate" }])
    );
}

#[tokio::test]
async fn a_pointer_escapes_the_parameter_name() {
    let path = "/api/v1/music-works?a%2Fb~c=1";
    let response = get(path, true, SecurityHeaders::default()).await;
    assert_eq!(body_json(response).await["errors"][0]["pointer"], "/a~1b~0c");
}

#[tokio::test]
async fn an_unknown_api_path_is_a_problem() {
    for path in ["/api", "/api/", "/api/v1/nope"] {
        let response = get(path, true, SecurityHeaders::default()).await;
        assert_eq!(response.status(), StatusCode::NOT_FOUND, "{path}");
        assert_eq!(header_value(&response, "content-type"), "application/problem+json");
        assert_eq!(body_json(response).await["type"], "/problems/not-found");
    }
}

#[tokio::test]
async fn a_body_over_the_limit_is_a_problem() {
    let (state, _) = signed_in(Vec::new(), Arc::new(NoWorks)).await;
    let app = router(state, &web_dir(), &SecurityHeaders::default());
    let request = Request::post("/api/v1/music-works")
        .header(header::CONTENT_LENGTH, 1024 * 1024 + 1)
        .body(Body::empty())
        .unwrap();
    let response = app.oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(header_value(&response, "content-type"), "application/problem+json");
    assert_eq!(body_json(response).await["type"], "/problems/too-large");
}

struct Stuck;

impl MusicWorkRepository for Stuck {
    fn list(
        &self,
        _after: Option<domain::shared::MusicWorkId>,
        _count: usize,
    ) -> PortFuture<'_, Vec<domain::library::MusicWorkSummary>> {
        Box::pin(std::future::pending())
    }
}

#[tokio::test(start_paused = true)]
async fn a_request_that_takes_too_long_is_a_problem() {
    let (state, cookie) = signed_in(Vec::new(), Arc::new(Stuck)).await;
    let app = router(state, &web_dir(), &SecurityHeaders::default());
    let request = Request::get("/api/v1/music-works")
        .header(header::COOKIE, cookie)
        .body(Body::empty())
        .unwrap();
    let response = app.oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::REQUEST_TIMEOUT);
    assert_eq!(header_value(&response, "content-type"), "application/problem+json");
    assert_eq!(body_json(response).await["type"], "/problems/timeout");
}

struct Panics;

impl DependencyProbe for Panics {
    fn name(&self) -> &'static str {
        "database"
    }
    fn probe(&self) -> ProbeFuture<'_> {
        Box::pin(async { Vec::new().remove(0) })
    }
}

#[tokio::test]
async fn a_panic_is_an_internal_problem() {
    let (state, _) = signed_in(vec![Arc::new(Panics)], Arc::new(NoWorks)).await;
    let app = router(state, &web_dir(), &SecurityHeaders::default());
    let request = Request::get("/health/ready").body(Body::empty()).unwrap();
    let response = app.oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(body_json(response).await["type"], "/problems/internal");
}
