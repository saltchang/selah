//! Checks the server against openapi/bundled.json: each response has a documented status, content type and body
//! schema, and the test calls every operation of the contract.
#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]

mod common;

use std::collections::BTreeSet;
use std::path::PathBuf;
use std::sync::Arc;

use api::{AppState, SecurityHeaders, router};
use application::error::{AppError, PortFuture};
use application::identity::{Identity, SignInLinks};
use application::library::MusicWorkRepository;
use axum::Router;
use axum::body::Body;
use axum::http::{HeaderMap, Request, header};
use domain::library::{MusicWorkSummary, WorkTitle};
use domain::shared::MusicWorkId;
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;
use uuid::Uuid;

const METHODS: [&str; 5] = ["get", "put", "post", "patch", "delete"];

enum Works {
    Count(u32),
    Failing(fn() -> AppError),
}

impl MusicWorkRepository for Works {
    fn list(&self, after: Option<MusicWorkId>, count: usize) -> PortFuture<'_, Vec<MusicWorkSummary>> {
        let result = match self {
            Self::Failing(error) => Err(error()),
            Self::Count(total) => Ok((1..=*total)
                .map(|n| MusicWorkSummary {
                    id: MusicWorkId::new(Uuid::from_u128(u128::from(n))),
                    title: WorkTitle::parse(&format!("Work {n}")).unwrap(),
                    version_count: n % 3,
                })
                .filter(|work| after.is_none_or(|after| work.id > after))
                .take(count)
                .collect()),
        };
        Box::pin(async { result })
    }
}

fn contract() -> Value {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../openapi/bundled.json");
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

fn app(works: Works, identity: &Arc<Identity>, sign_in_links: Option<Arc<SignInLinks>>) -> Router {
    let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("contract-web");
    std::fs::create_dir_all(&dir).unwrap();
    let state = AppState {
        probes: Vec::new(),
        music_works: Arc::new(works),
        identity: identity.clone(),
        sign_in_links,
    };
    router(state, &dir, &SecurityHeaders::default())
}

/// Follows a `$ref` to `#/components/...`, which the bundled contract uses for shared responses.
fn resolve<'a>(contract: &'a Value, value: &'a Value) -> &'a Value {
    value["$ref"]
        .as_str()
        .and_then(|reference| contract.pointer(reference.trim_start_matches('#')))
        .unwrap_or(value)
}

struct Checker {
    contract: Value,
    called: BTreeSet<String>,
    identity: Arc<Identity>,
    sign_in_links: Option<Arc<SignInLinks>>,
    cookie: String,
}

impl Checker {
    /// Sends `GET path` with the session cookie and checks the response against the operation of `template`.
    async fn get(&mut self, works: Works, template: &str, path: &str) -> (u16, Value) {
        let request = Request::get(path).header(header::COOKIE, &self.cookie);
        let (status, body, _) = self.call(works, template, request.body(Body::empty()).unwrap()).await;
        (status, body)
    }

    /// Sends `POST path` with the JSON `body`.
    async fn post(&mut self, path: &str, body: &Value) -> (u16, Value, HeaderMap) {
        let request = Request::post(path).header(header::CONTENT_TYPE, "application/json");
        self.call(
            Works::Count(0),
            path,
            request.body(Body::from(body.to_string())).unwrap(),
        )
        .await
    }

    /// Sends `request` and checks the response against the operation that `template` and its method document.
    async fn call(&mut self, works: Works, template: &str, request: Request<Body>) -> (u16, Value, HeaderMap) {
        let call = format!("{} {}", request.method(), request.uri());
        let operation = &self.contract["paths"][template][request.method().as_str().to_lowercase()];
        assert!(operation.is_object(), "the contract has no operation for {call}");
        self.called
            .insert(operation["operationId"].as_str().unwrap().to_owned());

        let response = app(works, &self.identity, self.sign_in_links.clone())
            .oneshot(request)
            .await
            .unwrap();
        let status = response.status().as_u16();
        let headers = response.headers().clone();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();

        let documented = resolve(&self.contract, &operation["responses"][status.to_string()]);
        assert!(
            documented.is_object(),
            "{call} returned the undocumented status {status}"
        );
        if documented.get("content").is_none() {
            assert!(bytes.is_empty(), "{call} {status} returned an undocumented body");
            return (status, Value::Null, headers);
        }
        let content_type = headers[header::CONTENT_TYPE].to_str().unwrap();
        let schema = &documented["content"][content_type]["schema"];
        assert!(
            schema.is_object(),
            "{call} {status} returned the undocumented content type {content_type}"
        );
        let body: Value = serde_json::from_slice(&bytes).unwrap();
        let root = json!({ "$ref": schema["$ref"], "components": self.contract["components"] });
        let validator = jsonschema::validator_for(&root).unwrap();
        let errors: Vec<String> = validator.iter_errors(&body).map(|error| error.to_string()).collect();
        assert!(
            errors.is_empty(),
            "{call} {status} body {body} breaks the schema: {errors:?}"
        );
        (status, body, headers)
    }

    fn operations(&self) -> BTreeSet<String> {
        self.contract["paths"]
            .as_object()
            .unwrap()
            .values()
            .flat_map(|item| {
                METHODS
                    .iter()
                    .filter_map(|method| item[*method]["operationId"].as_str())
            })
            .map(str::to_owned)
            .collect()
    }
}

/// Calls `setPassword` and `signIn` with each documented status, and leaves the session cookie in `checker`.
async fn sets_a_password_and_signs_in(checker: &mut Checker, link: &str) {
    let setup = "/api/v1/password-setup";
    let session = "/api/v1/session";

    let (status, short, _) = checker.post(setup, &json!({ "token": "x", "password": "short" })).await;
    assert_eq!(status, 422);
    assert_eq!(
        short["errors"],
        json!([
            { "pointer": "/token", "code": "invalid" },
            { "pointer": "/password", "code": "invalid" },
        ])
    );
    let (status, ..) = checker.post(setup, &json!({ "token": link })).await;
    assert_eq!(status, 422);
    let not_json = Request::post(setup).body(Body::from("token")).unwrap();
    let (status, bad_request, _) = checker.call(Works::Count(0), setup, not_json).await;
    assert_eq!((status, &bad_request["type"]), (400, &json!("/problems/bad-request")));
    let set = json!({ "token": link, "password": common::PASSWORD });
    assert_eq!(checker.post(setup, &set).await.0, 204);
    assert_eq!(checker.post(setup, &set).await.0, 404);

    let sign_in = json!({ "email": common::EMAIL, "password": common::PASSWORD });
    let (status, _, headers) = checker.post(session, &sign_in).await;
    assert_eq!(status, 204);
    let cookie = headers[header::SET_COOKIE].to_str().unwrap();
    let (pair, attributes) = cookie.split_once("; ").unwrap();
    assert!(pair.starts_with("__Host-selah_session="), "{cookie}");
    assert_eq!(attributes, "Path=/; Max-Age=7776000; Secure; HttpOnly; SameSite=Lax");
    pair.clone_into(&mut checker.cookie);

    let (status, ..) = checker.post(session, &json!({ "email": "x", "password": "y" })).await;
    assert_eq!(status, 422);
    let wrong = json!({ "email": common::EMAIL, "password": "an incorrect password" });
    let mut statuses = Vec::new();
    let mut retry_after = None;
    for _ in 0..6 {
        let (status, _, headers) = checker.post(session, &wrong).await;
        statuses.push(status);
        retry_after = headers.get(header::RETRY_AFTER).cloned();
    }
    assert_eq!(statuses, [401, 401, 401, 401, 401, 429]);
    assert_eq!(retry_after.unwrap(), "900");
}

const METHODS_PATH: &str = "/api/v1/sign-in-methods";
const LINKS_PATH: &str = "/api/v1/sign-in-links";
const LINK_SESSION_PATH: &str = "/api/v1/sign-in-links/session";

/// Calls `getSignInMethods` and the sign-in link operations as a deployment without SMTP answers them.
async fn offers_no_sign_in_link_without_smtp(checker: &mut Checker) {
    let links = checker.sign_in_links.take();
    let request = Request::get(METHODS_PATH).body(Body::empty()).unwrap();
    let (status, off, _) = checker.call(Works::Count(0), METHODS_PATH, request).await;
    assert_eq!((status, off), (200, json!({ "sign_in_link": false })));
    let email = json!({ "email": common::EMAIL });
    assert_eq!(checker.post(LINKS_PATH, &email).await.0, 404);
    let token = json!({ "token": "0".repeat(64) });
    assert_eq!(checker.post(LINK_SESSION_PATH, &token).await.0, 404);
    checker.sign_in_links = links;
}

/// Calls `getSignInMethods`, `requestSignInLink` and `signInWithLink` with each documented status.
async fn signs_in_with_a_link(checker: &mut Checker, members: &common::Members) {
    offers_no_sign_in_link_without_smtp(checker).await;
    let links_path = LINKS_PATH;
    let session = LINK_SESSION_PATH;
    let links = checker.sign_in_links.clone().unwrap();
    let request = Request::get(METHODS_PATH).body(Body::empty()).unwrap();
    let (status, on, _) = checker.call(Works::Count(0), METHODS_PATH, request).await;
    assert_eq!((status, on), (200, json!({ "sign_in_link": true })));
    let request = json!({ "email": common::EMAIL });
    let (status, ..) = checker.post(links_path, &json!({ "email": "x" })).await;
    assert_eq!(status, 422);
    let (status, _, headers) = checker.post(links_path, &request).await;
    assert_eq!(status, 202);
    let cookie = headers[header::SET_COOKIE].to_str().unwrap();
    let (pair, attributes) = cookie.split_once("; ").unwrap();
    assert!(pair.starts_with("__Host-selah_sign_in_attempt="), "{cookie}");
    assert_eq!(attributes, "Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax");
    let link = common::mail_latest(members, &links).await.unwrap();

    let use_link = |cookie: &str, token: &str| {
        Request::post(session)
            .header(header::CONTENT_TYPE, "application/json")
            .header(header::COOKIE, cookie)
            .body(Body::from(json!({ "token": token }).to_string()))
            .unwrap()
    };
    let (status, ..) = checker.call(Works::Count(0), session, use_link(pair, "x")).await;
    assert_eq!(status, 422);
    let (status, ..) = checker.call(Works::Count(0), session, use_link("other=1", &link)).await;
    assert_eq!(status, 404);
    let (status, _, headers) = checker.call(Works::Count(0), session, use_link(pair, &link)).await;
    assert_eq!(status, 204);
    let cookies: Vec<&str> = headers
        .get_all(header::SET_COOKIE)
        .iter()
        .map(|value| value.to_str().unwrap())
        .collect();
    assert!(cookies[0].starts_with("__Host-selah_session="), "{cookies:?}");
    assert_eq!(
        cookies[1],
        "__Host-selah_sign_in_attempt=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax"
    );
    let (status, ..) = checker.call(Works::Count(0), session, use_link(pair, &link)).await;
    assert_eq!(status, 404);

    let mut statuses = Vec::new();
    let mut retry_after = None;
    for _ in 0..5 {
        let (status, _, headers) = checker.post(links_path, &request).await;
        statuses.push(status);
        retry_after = headers.get(header::RETRY_AFTER).cloned();
    }
    assert_eq!(statuses, [202, 202, 202, 202, 429]);
    assert_eq!(retry_after.unwrap(), "3600");
}

#[tokio::test]
async fn every_operation_conforms_to_the_contract() {
    let members = Arc::default();
    let identity = common::identity(&members);
    let link = common::setup_link(&identity).await;
    let mut checker = Checker {
        contract: contract(),
        called: BTreeSet::new(),
        identity,
        sign_in_links: Some(common::sign_in_links(&members)),
        cookie: String::new(),
    };
    let list = "/api/v1/music-works";
    let session = "/api/v1/session";

    let (status, unauthenticated) = checker.get(Works::Count(1), list, list).await;
    assert_eq!(
        (status, &unauthenticated["type"]),
        (401, &json!("/problems/unauthenticated"))
    );

    sets_a_password_and_signs_in(&mut checker, &link).await;
    signs_in_with_a_link(&mut checker, &members).await;

    let (status, first) = checker.get(Works::Count(51), list, list).await;
    assert_eq!((status, first["items"].as_array().unwrap().len()), (200, 50));
    let cursor = first["next_cursor"].as_str().unwrap();
    let (status, final_page) = checker
        .get(Works::Count(51), list, &format!("{list}?cursor={cursor}&limit=50"))
        .await;
    assert_eq!((status, final_page["items"].as_array().unwrap().len()), (200, 1));
    assert_eq!(final_page["next_cursor"], Value::Null);

    let (status, invalid) = checker
        .get(Works::Count(0), list, &format!("{list}?limit=51&cursor=x&sort=title"))
        .await;
    assert_eq!((status, &invalid["type"]), (422, &json!("/problems/validation")));
    assert_eq!(
        invalid["errors"],
        json!([
            { "pointer": "/limit", "code": "invalid" },
            { "pointer": "/cursor", "code": "invalid" },
            { "pointer": "/sort", "code": "unknown" },
        ])
    );

    let refused = || AppError::Unavailable("connection refused".to_owned());
    let (status, _) = checker.get(Works::Failing(refused), list, list).await;
    assert_eq!(status, 503);
    let bad_row = || AppError::Unexpected("invalid row".to_owned());
    let (status, internal) = checker.get(Works::Failing(bad_row), list, list).await;
    assert_eq!(status, 500);
    assert!(!internal.to_string().contains("invalid row"), "{internal}");

    let sign_out = |cookie: &str| {
        Request::delete(session)
            .header(header::COOKIE, cookie)
            .body(Body::empty())
            .unwrap()
    };
    let cookie = checker.cookie.clone();
    let (status, _, headers) = checker.call(Works::Count(0), session, sign_out(&cookie)).await;
    assert_eq!(status, 204);
    assert_eq!(
        headers[header::SET_COOKIE],
        "__Host-selah_session=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax"
    );
    assert_eq!(checker.get(Works::Count(1), list, list).await.0, 401);
    let (status, ..) = checker.call(Works::Count(0), session, sign_out("other=1")).await;
    assert_eq!(status, 401);

    assert_eq!(
        checker.called,
        checker.operations(),
        "each operation of the contract needs a call in this test"
    );
}
