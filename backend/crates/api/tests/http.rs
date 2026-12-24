#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]

mod common;

use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use api::{AppState, SecurityHeaders, router};
use application::error::{AppError, PortFuture};
use application::idempotency::IdempotentRequest;
use application::library::MusicWorkRepository;
use application::readiness::{DependencyProbe, ProbeFuture};
use axum::Router;
use axum::body::Body;
use axum::extract::ConnectInfo;
use axum::http::{Method, Request, StatusCode, header};
use axum::response::Response;
use domain::audit::AuditEvent;
use domain::identity::MfaPolicy;
use domain::library::{MusicWork, MusicWorkSummary, NewMusicWork, Revision, WorkDetails, WorkTitle};
use domain::shared::MusicWorkId;
use futures_util::StreamExt;
use http_body_util::BodyExt;
use tokio::time::Instant;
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

/// No music work. A request that reaches `create` or `update` fails with a `500`.
struct NoWorks;

impl MusicWorkRepository for NoWorks {
    fn list(&self, _after: Option<MusicWorkId>, _count: usize) -> PortFuture<'_, Vec<MusicWorkSummary>> {
        Box::pin(async { Ok(Vec::new()) })
    }

    fn find(&self, _: MusicWorkId) -> PortFuture<'_, MusicWork> {
        Box::pin(async { Err(AppError::NotFound) })
    }

    fn create<'a>(
        &'a self,
        _: &'a NewMusicWork,
        _: Option<&'a IdempotentRequest>,
        _: AuditEvent,
    ) -> PortFuture<'a, MusicWorkSummary> {
        Box::pin(async { Err(AppError::Unexpected("create ran".to_owned())) })
    }

    fn delete(&self, _: MusicWorkId, _: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(async { Err(AppError::Unexpected("delete ran".to_owned())) })
    }

    fn update<'a>(
        &'a self,
        _: MusicWorkId,
        _: Revision,
        _: &'a WorkTitle,
        _: &'a WorkDetails,
        _: AuditEvent,
    ) -> PortFuture<'a, MusicWork> {
        Box::pin(async { Err(AppError::Unexpected("update ran".to_owned())) })
    }
}

/// nextest runs each test in its own process, and every process writes the same files.
/// A file is replaced by a rename, so a test that serves it never reads a truncated file.
fn web_dir() -> PathBuf {
    static DIR: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
    DIR.get_or_init(|| {
        let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("api-web");
        std::fs::create_dir_all(dir.join("assets")).unwrap();
        let write = |name: &str, contents: &str| {
            let staged = dir.join(format!("{name}.{}", std::process::id()));
            std::fs::write(&staged, contents).unwrap();
            std::fs::rename(staged, dir.join(name)).unwrap();
        };
        write("index.html", "<!doctype html><title>selah</title>");
        std::fs::create_dir_all(dir.join("sign-in")).unwrap();
        let pages = ["zh-Hant-TW", "en"].into_iter().flat_map(|locale| {
            [
                "",
                "-link",
                "-google",
                "-link-google",
                "-passkey",
                "-link-passkey-google",
            ]
            .into_iter()
            .flat_map(move |methods| ["", "-app"].map(|page| format!("sign-in/{locale}{methods}{page}.html")))
        });
        for name in pages {
            write(&name, &name);
        }
        write("assets/index-abc123.js", "export {};");
        write("assets/index-abc123.js.gz", "gzip of the script");
        dir
    })
    .clone()
}

async fn get(path: &str, database_up: bool, headers: SecurityHeaders) -> Response {
    send(Method::GET, path, database_up, headers).await
}

/// The state of an API server, and the `Cookie` header of a signed-in member.
async fn signed_in(
    probes: Vec<Arc<dyn DependencyProbe>>,
    music_works: Arc<dyn MusicWorkRepository>,
) -> (AppState, String) {
    signed_in_as(&Arc::default(), probes, music_works).await
}

async fn signed_in_as(
    members: &Arc<common::Members>,
    probes: Vec<Arc<dyn DependencyProbe>>,
    music_works: Arc<dyn MusicWorkRepository>,
) -> (AppState, String) {
    let identity = common::identity(members);
    let cookie = common::session_cookie(&identity).await;
    let scores = Arc::new(common::Scores::default());
    let state = AppState {
        probes,
        music_works,
        versions: scores.clone(),
        score_files: scores.clone(),
        score_store: scores,
        people: Arc::new(common::People),
        search: Arc::new(common::Found),
        links: Arc::new(common::Links),
        recent_versions: Arc::new(common::OpenedVersions::default()),
        identity,
        totp: common::totp(members),
        membership: common::membership(members),
        google: None,
        sign_in_links: None,
        passkeys: None,
        mfa: MfaPolicy::Required,
        clock: members.clone(),
        trusted_proxies: Arc::new([]),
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
    for (path, allow) in [("/api/v1/music-works", "GET,HEAD,POST"), ("/health/live", "GET,HEAD")] {
        let response = send(Method::DELETE, path, true, SecurityHeaders::default()).await;
        assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED, "{path}");
        assert_eq!(header_value(&response, "content-type"), "application/problem+json");
        assert_eq!(header_value(&response, "allow"), allow);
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
    fn list(&self, _after: Option<MusicWorkId>, _count: usize) -> PortFuture<'_, Vec<MusicWorkSummary>> {
        Box::pin(std::future::pending())
    }

    fn find(&self, _: MusicWorkId) -> PortFuture<'_, MusicWork> {
        Box::pin(std::future::pending())
    }

    fn create<'a>(
        &'a self,
        _: &'a NewMusicWork,
        _: Option<&'a IdempotentRequest>,
        _: AuditEvent,
    ) -> PortFuture<'a, MusicWorkSummary> {
        Box::pin(std::future::pending())
    }

    fn delete(&self, _: MusicWorkId, _: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(std::future::pending())
    }

    fn update<'a>(
        &'a self,
        _: MusicWorkId,
        _: Revision,
        _: &'a WorkTitle,
        _: &'a WorkDetails,
        _: AuditEvent,
    ) -> PortFuture<'a, MusicWork> {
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
    let started = Instant::now();
    let response = app.oneshot(request).await.unwrap();
    assert_eq!(started.elapsed(), Duration::from_secs(30));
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

/// Sends `POST /api/v1/music-works` with `headers` and `body` as a signed-in member of `members`.
async fn create(members: &Arc<common::Members>, headers: &[(&str, &str)], body: &str) -> Response {
    let (state, cookie) = signed_in_as(members, Vec::new(), Arc::new(NoWorks)).await;
    let app = router(state, &web_dir(), &SecurityHeaders::default());
    let request = headers.iter().fold(
        Request::post("/api/v1/music-works")
            .header(header::COOKIE, cookie)
            .header(header::CONTENT_TYPE, "application/json"),
        |request, (name, value)| request.header(*name, *value),
    );
    app.oneshot(request.body(Body::from(body.to_owned())).unwrap())
        .await
        .unwrap()
}

async fn problem_type(response: Response) -> (StatusCode, serde_json::Value) {
    let status = response.status();
    (status, body_json(response).await["type"].clone())
}

#[tokio::test]
async fn a_change_that_another_site_sends_is_forbidden() {
    let members = Arc::default();
    for headers in [
        [("sec-fetch-site", "cross-site"), ("origin", "https://selah.example")],
        [("sec-fetch-site", "same-site"), ("origin", "https://selah.example")],
        [("host", "selah.example"), ("origin", "https://evil.example")],
        [("host", "selah.example"), ("origin", "null")],
    ] {
        let response = create(&members, &headers, r#"{"title":"One"}"#).await;
        assert_eq!(
            problem_type(response).await,
            (StatusCode::FORBIDDEN, "/problems/forbidden".into()),
            "{headers:?}"
        );
    }
}

#[tokio::test]
async fn a_change_from_the_same_site_or_from_a_client_without_a_browser_reaches_the_use_case() {
    let members = Arc::default();
    for headers in [
        vec![("sec-fetch-site", "same-origin")],
        vec![("host", "selah.example"), ("origin", "https://selah.example")],
        vec![],
    ] {
        let response = create(&members, &headers, r#"{"title":"One"}"#).await;
        assert_eq!(response.status(), StatusCode::INTERNAL_SERVER_ERROR, "{headers:?}");
    }
}

#[tokio::test]
async fn a_viewer_may_not_create_a_music_work() {
    let members = Arc::new(common::Members::default());
    members.viewer.store(true, std::sync::atomic::Ordering::Relaxed);
    let response = create(&members, &[], r#"{"title":"One"}"#).await;
    assert_eq!(
        problem_type(response).await,
        (StatusCode::FORBIDDEN, "/problems/forbidden".into())
    );
}

#[tokio::test]
async fn a_body_with_an_unknown_field_does_not_reach_the_use_case() {
    let response = create(&Arc::default(), &[], r#"{"title":"One","composer":"x"}"#).await;
    assert_eq!(
        problem_type(response).await,
        (StatusCode::UNPROCESSABLE_ENTITY, "/problems/validation".into())
    );
}

#[tokio::test]
async fn a_body_that_is_not_json_is_a_problem() {
    let response = create(&Arc::default(), &[], r#"{"title":"#).await;
    assert_eq!(header_value(&response, "content-type"), "application/problem+json");
    assert_eq!(
        problem_type(response).await,
        (StatusCode::BAD_REQUEST, "/problems/bad-request".into())
    );
}

#[tokio::test]
async fn an_invalid_idempotency_key_does_not_reach_the_use_case() {
    let response = create(&Arc::default(), &[("idempotency-key", "")], r#"{"title":"One"}"#).await;
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
}

/// An API server whose score file store is down, with no music work, and a signed-in member's `Cookie` header.
async fn score_store_down() -> (axum::Router, String) {
    let members: Arc<common::Members> = Arc::default();
    let identity = common::identity(&members);
    let cookie = common::session_cookie(&identity).await;
    let scores = Arc::new(common::Scores::default());
    scores.store_down.store(true, std::sync::atomic::Ordering::Relaxed);
    let state = AppState {
        probes: Vec::new(),
        music_works: Arc::new(NoWorks),
        versions: scores.clone(),
        score_files: scores.clone(),
        score_store: scores,
        people: Arc::new(common::People),
        search: Arc::new(common::Found),
        links: Arc::new(common::Links),
        recent_versions: Arc::new(common::OpenedVersions::default()),
        identity,
        totp: common::totp(&members),
        membership: common::membership(&members),
        google: None,
        sign_in_links: None,
        passkeys: None,
        mfa: MfaPolicy::Required,
        clock: members,
        trusted_proxies: Arc::new([]),
    };
    (router(state, &web_dir(), &SecurityHeaders::default()), cookie)
}

#[tokio::test]
async fn the_works_list_answers_while_the_score_file_store_is_down() {
    let (app, cookie) = score_store_down().await;
    let upload = format!("/api/v1/versions/{}/score-files/staff", common::VERSION.as_uuid());
    let request = Request::put(upload).header(header::COOKIE, &cookie);
    let response = app
        .clone()
        .oneshot(request.body(Body::from(common::PDF)).unwrap())
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);

    let request = Request::get("/api/v1/music-works").header(header::COOKIE, &cookie);
    let response = app.oneshot(request.body(Body::empty()).unwrap()).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
}

#[tokio::test]
async fn a_client_without_a_session_downloads_no_score_file() {
    let (app, _) = score_store_down().await;
    let content = format!("/api/v1/score-files/{}/content", uuid::Uuid::from_u128(100));
    let response = app
        .oneshot(Request::get(content).body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn an_upload_over_the_score_file_limit_without_a_length_is_a_problem() {
    let members: Arc<common::Members> = Arc::default();
    let (state, cookie) = signed_in_as(&members, Vec::new(), Arc::new(NoWorks)).await;
    let app = router(state, &web_dir(), &SecurityHeaders::default());
    let chunk = vec![b'%'; 1024 * 1024];
    let chunks = (0..51).map(move |_| Ok::<_, std::io::Error>(chunk.clone()));
    let body = Body::from_stream(futures_util::stream::iter(chunks));
    let upload = format!("/api/v1/versions/{}/score-files/staff", common::VERSION.as_uuid());
    let request = Request::put(upload).header(header::COOKIE, cookie).body(body).unwrap();
    let (status, problem) = problem_type(app.oneshot(request).await.unwrap()).await;
    assert_eq!(
        (status, problem),
        (StatusCode::PAYLOAD_TOO_LARGE, serde_json::json!("/problems/too-large"))
    );
}

/// Sends a PDF upload whose body is `body`, and answers with the status, the problem type and how long the server
/// took.
async fn upload_with(body: Body) -> (StatusCode, serde_json::Value, Duration) {
    let members: Arc<common::Members> = Arc::default();
    let (state, cookie) = signed_in_as(&members, Vec::new(), Arc::new(NoWorks)).await;
    let app = router(state, &web_dir(), &SecurityHeaders::default());
    let upload = format!("/api/v1/versions/{}/score-files/staff", common::VERSION.as_uuid());
    let request = Request::put(upload).header(header::COOKIE, cookie).body(body).unwrap();
    let started = Instant::now();
    let response = app.oneshot(request).await.unwrap();
    let took = started.elapsed();
    let status = response.status();
    let problem = if status.is_success() {
        serde_json::Value::Null
    } else {
        body_json(response).await["type"].clone()
    };
    (status, problem, took)
}

/// The PDF fixture, then `count` more bytes, each `gap` after the one before.
fn pdf_then_bytes(count: usize, gap: Duration) -> Body {
    let first = futures_util::stream::once(async { Ok::<_, std::io::Error>(common::PDF.to_vec()) });
    let rest = futures_util::stream::iter(0..count).then(move |_| async move {
        tokio::time::sleep(gap).await;
        Ok(vec![b'\n'])
    });
    Body::from_stream(first.chain(rest))
}

#[tokio::test(start_paused = true)]
async fn an_upload_that_sends_data_at_least_every_30_seconds_takes_longer_than_30_seconds() {
    let (status, _, took) = upload_with(pdf_then_bytes(6, Duration::from_secs(20))).await;
    assert_eq!((status, took), (StatusCode::OK, Duration::from_mins(2)));
}

/// What `upload_with` answers when the client sends no data for 30 seconds.
fn idle_timeout() -> (StatusCode, serde_json::Value, Duration) {
    (
        StatusCode::REQUEST_TIMEOUT,
        serde_json::json!("/problems/timeout"),
        Duration::from_secs(30),
    )
}

#[tokio::test(start_paused = true)]
async fn an_upload_that_sends_no_data_for_30_seconds_is_a_problem() {
    let first = futures_util::stream::once(async { Ok::<_, std::io::Error>(common::PDF.to_vec()) });
    let body = Body::from_stream(first.chain(futures_util::stream::pending()));
    assert_eq!(upload_with(body).await, idle_timeout());
}

#[tokio::test(start_paused = true)]
async fn an_upload_whose_client_sends_no_body_is_a_problem() {
    let body = Body::from_stream(futures_util::stream::pending::<Result<Vec<u8>, std::io::Error>>());
    assert_eq!(upload_with(body).await, idle_timeout());
}

#[tokio::test(start_paused = true)]
async fn an_upload_that_takes_longer_than_10_minutes_is_a_problem() {
    let (status, problem, took) = upload_with(pdf_then_bytes(usize::MAX, Duration::from_secs(20))).await;
    assert_eq!(
        (status, problem, took),
        (
            StatusCode::REQUEST_TIMEOUT,
            serde_json::json!("/problems/timeout"),
            Duration::from_mins(10)
        )
    );
}

const CLIENT: [u8; 4] = [198, 51, 100, 7];
const PROXY: [u8; 4] = [172, 31, 81, 2];

/// A router with Google and sign-in links, which trusts the `X-Forwarded-For` of `trusted_proxies`.
async fn counting_clients(members: &Arc<common::Members>, trusted_proxies: &[[u8; 4]]) -> Router {
    let (mut state, _) = signed_in_as(members, Vec::new(), Arc::new(NoWorks)).await;
    state.google = Some(common::google(members));
    state.sign_in_links = Some(common::sign_in_links(members));
    state.passkeys = Some(common::passkeys(members));
    state.trusted_proxies = trusted_proxies.iter().map(|proxy| IpAddr::from(*proxy)).collect();
    router(state, &web_dir(), &SecurityHeaders::default())
}

/// The `n`th request to `path`, sent from the connection peer `peer` with `X-Forwarded-For: forwarded`. A `POST` has
/// the body of the `n`th distinct email, so the limit of each email does not answer first.
fn request_from(peer: [u8; 4], forwarded: &str, path: &str, n: usize) -> Request<Body> {
    let builder = Request::builder().uri(path).header("x-forwarded-for", forwarded);
    let body = match path {
        "/api/v1/sign-in/google" => return with_peer(builder.body(Body::empty()).unwrap(), peer),
        "/api/v1/session" => format!(
            r#"{{"email":"member{n}@example.org","password":"{}"}}"#,
            common::PASSWORD
        ),
        "/api/v1/held-invitation" => format!(r#"{{"token":"{n:064x}"}}"#),
        "/api/v1/invitation-acceptances" => format!(
            r#"{{"token":"{n:064x}","display_name":"Member","password":"{}"}}"#,
            common::PASSWORD
        ),
        _ => format!(r#"{{"email":"member{n}@example.org"}}"#),
    };
    let request = builder
        .method(Method::POST)
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(body))
        .unwrap();
    with_peer(request, peer)
}

fn with_peer(mut request: Request<Body>, peer: [u8; 4]) -> Request<Body> {
    request
        .extensions_mut()
        .insert(ConnectInfo(SocketAddr::from((peer, 40000))));
    request
}

async fn statuses(app: &Router, requests: impl IntoIterator<Item = Request<Body>>) -> Vec<u16> {
    let mut statuses = Vec::new();
    for request in requests {
        statuses.push(app.clone().oneshot(request).await.unwrap().status().as_u16());
    }
    statuses
}

/// Sends 21 requests to `path` from one client, each with another `X-Forwarded-For`, then one from another client.
async fn from_one_client_then_another(path: &str) -> (Vec<u16>, Arc<common::Members>) {
    let members = Arc::new(common::Members::default());
    let app = counting_clients(&members, &[]).await;
    let spoofed = (0..21).map(|n| request_from(CLIENT, &format!("203.0.113.{n}"), path, n));
    let mut sent = statuses(&app, spoofed).await;
    sent.extend(statuses(&app, [request_from([198, 51, 100, 8], "", path, 21)]).await);
    (sent, members)
}

fn twenty_then(allowed: u16) -> Vec<u16> {
    let mut expected = vec![allowed; 20];
    expected.extend([429, allowed]);
    expected
}

#[tokio::test]
async fn the_21st_password_sign_in_of_a_client_in_a_minute_is_rate_limited() {
    let (statuses, _) = from_one_client_then_another("/api/v1/session").await;
    assert_eq!(statuses, twenty_then(401));
}

#[tokio::test]
async fn the_21st_google_sign_in_of_a_client_in_a_minute_is_rate_limited_and_starts_no_attempt() {
    let (statuses, members) = from_one_client_then_another("/api/v1/sign-in/google").await;
    assert_eq!(statuses, twenty_then(303));
    assert_eq!(members.started_attempts().0, 21);
}

#[tokio::test]
async fn the_21st_passkey_sign_in_of_a_client_in_a_minute_is_rate_limited_and_starts_no_attempt() {
    let (statuses, members) = from_one_client_then_another("/api/v1/sign-in/passkey").await;
    assert_eq!(statuses, twenty_then(200));
    assert_eq!(members.started_passkey_attempts(), 21);
}

#[tokio::test]
async fn the_21st_sign_in_link_request_of_a_client_in_an_hour_is_rate_limited_and_queues_no_mail() {
    let (statuses, members) = from_one_client_then_another("/api/v1/sign-in-links").await;
    assert_eq!(statuses, twenty_then(202));
    assert_eq!(members.started_attempts().1, 21);
}

#[tokio::test]
async fn the_21st_request_of_a_client_in_a_minute_for_the_invitation_of_a_link_is_rate_limited() {
    let (statuses, _) = from_one_client_then_another("/api/v1/held-invitation").await;
    assert_eq!(statuses, twenty_then(404));
}

#[tokio::test]
async fn the_21st_acceptance_of_a_client_in_a_minute_is_rate_limited() {
    let (statuses, _) = from_one_client_then_another("/api/v1/invitation-acceptances").await;
    assert_eq!(statuses, twenty_then(404));
}

#[tokio::test]
async fn behind_a_trusted_proxy_each_client_that_the_proxy_names_counts_on_its_own() {
    let members = Arc::new(common::Members::default());
    let app = counting_clients(&members, &[PROXY]).await;
    let path = "/api/v1/session";
    let clients = (0..21).map(|n| request_from(PROXY, &format!("203.0.113.9, 198.51.100.{n}"), path, n));
    assert_eq!(statuses(&app, clients).await, vec![401; 21]);

    let one_client = (0..21).map(|n| request_from(PROXY, &format!("203.0.113.{n}, 198.51.100.200"), path, n));
    assert_eq!(statuses(&app, one_client).await.last(), Some(&429));
}

async fn first_page(state: AppState, request: axum::http::request::Builder) -> (Response, String) {
    let app = router(state, &web_dir(), &SecurityHeaders::default());
    let (parts, body) = app
        .oneshot(request.body(Body::empty()).unwrap())
        .await
        .unwrap()
        .into_parts();
    let text = String::from_utf8(body.collect().await.unwrap().to_bytes().to_vec()).unwrap();
    (Response::from_parts(parts, Body::empty()), text)
}

#[tokio::test]
async fn a_visitor_gets_the_sign_in_page_of_the_deployment_in_the_locale_of_the_browser() {
    let members = Arc::default();
    let cases = [
        (None, "zh-Hant-TW"),
        (Some("en-US,en;q=0.9"), "en"),
        (Some("zh-TW,zh;q=0.9,en;q=0.8"), "zh-Hant-TW"),
        (Some("fr-FR, zh-CN;q=0.9, en;q=0.5"), "en"),
        (Some("zh-HK"), "zh-Hant-TW"),
        (Some("zh-Hant-CN"), "zh-Hant-TW"),
        (Some("zh-Hans-TW, en;q=0.5"), "en"),
        (Some("zh-TW;q=0.1, en;q=0.9"), "en"),
        (Some("en;q=0, de"), "zh-Hant-TW"),
        (Some("*"), "zh-Hant-TW"),
    ];
    for (accept_language, locale) in cases {
        let (state, _) = signed_in_as(&members, vec![], Arc::new(NoWorks)).await;
        let state = AppState {
            sign_in_links: Some(common::sign_in_links(&members)),
            ..state
        };
        let request = accept_language.iter().fold(Request::get("/"), |request, value| {
            request.header(header::ACCEPT_LANGUAGE, *value)
        });
        let (response, body) = first_page(state, request).await;
        assert_eq!(response.status(), StatusCode::OK, "{accept_language:?}");
        assert_eq!(body, format!("sign-in/{locale}-link.html"), "{accept_language:?}");
        assert_eq!(header_value(&response, "vary"), "cookie, accept-language");
        assert_eq!(header_value(&response, "cache-control"), "no-cache");
        assert!(header_value(&response, header::CONTENT_TYPE.as_str()).starts_with("text/html"));
    }
}

#[tokio::test]
async fn the_sign_in_page_offers_the_methods_of_the_deployment() {
    let members = Arc::default();
    let cases = [
        (false, false, false, "sign-in/en.html"),
        (true, false, false, "sign-in/en-link.html"),
        (false, true, false, "sign-in/en-passkey.html"),
        (false, false, true, "sign-in/en-google.html"),
        (true, false, true, "sign-in/en-link-google.html"),
        (true, true, true, "sign-in/en-link-passkey-google.html"),
    ];
    for (link, passkey, google, page) in cases {
        let (state, _) = signed_in_as(&members, vec![], Arc::new(NoWorks)).await;
        let state = AppState {
            sign_in_links: link.then(|| common::sign_in_links(&members)),
            passkeys: passkey.then(|| common::passkeys(&members)),
            google: google.then(|| common::google(&members)),
            ..state
        };
        let (_, body) = first_page(state, Request::get("/").header(header::ACCEPT_LANGUAGE, "en")).await;
        assert_eq!(body, page);
    }
}

#[tokio::test]
async fn a_browser_with_a_session_cookie_gets_the_web_client() {
    let (state, cookie) = signed_in(vec![], Arc::new(NoWorks)).await;
    let request = Request::get("/")
        .header(header::COOKIE, cookie)
        .header(header::ACCEPT_LANGUAGE, "en");
    let (response, body) = first_page(state, request).await;
    assert_eq!(body, "<!doctype html><title>selah</title>");
    assert_eq!(header_value(&response, "vary"), "cookie, accept-language");
}

#[tokio::test]
async fn the_first_page_ignores_the_validators_of_the_page_that_the_browser_kept() {
    let (state, cookie) = signed_in(vec![], Arc::new(NoWorks)).await;
    let request = Request::get("/")
        .header(header::COOKIE, cookie)
        .header(header::IF_MODIFIED_SINCE, "Fri, 31 Dec 2100 23:59:59 GMT")
        .header(header::IF_NONE_MATCH, "*");
    let (response, body) = first_page(state, request).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(body, "<!doctype html><title>selah</title>");
}

#[tokio::test]
async fn the_app_sign_in_page_is_the_sign_in_page_for_a_visitor_and_the_web_client_for_a_member() {
    let (state, _) = signed_in(vec![], Arc::new(NoWorks)).await;
    let visitor = Request::get("/app-sign-in").header(header::ACCEPT_LANGUAGE, "en");
    let (response, body) = first_page(state, visitor).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(body, "sign-in/en-app.html");
    assert_eq!(header_value(&response, "vary"), "cookie, accept-language");

    let (state, cookie) = signed_in(vec![], Arc::new(NoWorks)).await;
    let member = Request::get("/app-sign-in").header(header::COOKIE, cookie);
    let (_, body) = first_page(state, member).await;
    assert_eq!(body, "<!doctype html><title>selah</title>");
}
