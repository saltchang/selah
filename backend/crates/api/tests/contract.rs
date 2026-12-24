//! Checks the server against openapi/bundled.json: each response has a documented status, content type and body
//! schema, and the test calls every operation of the contract.
#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]

mod common;

use std::collections::BTreeSet;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::Ordering;

use api::{AppState, SecurityHeaders, router};
use application::error::{AppError, PortFuture};
use application::idempotency::IdempotentRequest;
use application::identity::passkey::Passkeys;
use application::identity::provider::ProviderSignIn;
use application::identity::{Identity, SignInLinks, Totp};
use application::library::MusicWorkRepository;
use axum::Router;
use axum::body::Body;
use axum::http::{HeaderMap, Request, header};
use domain::audit::AuditEvent;
use domain::identity::MfaPolicy;
use domain::library::{MusicWork, MusicWorkSummary, NewMusicWork, Revision, Subtitle, WorkDetails, WorkTitle};
use domain::shared::MusicWorkId;
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;
use uuid::Uuid;

const METHODS: [&str; 5] = ["get", "put", "post", "patch", "delete"];
const APP_CHALLENGE: &str = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const NO_APP_SIGN_IN: &str = "__Host-selah_app_sign_in=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax";

fn app_sign_in_cookie() -> String {
    format!("__Host-selah_app_sign_in={APP_CHALLENGE}.s1; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax")
}

fn set_cookies(headers: &HeaderMap) -> Vec<String> {
    headers
        .get_all(header::SET_COOKIE)
        .iter()
        .map(|value| value.to_str().unwrap().to_owned())
        .collect()
}

enum Works {
    Count(u32),
    Failing(fn() -> AppError),
}

fn work(n: u32) -> MusicWorkSummary {
    MusicWorkSummary {
        id: MusicWorkId::new(Uuid::from_u128(u128::from(n))),
        title: WorkTitle::parse(&format!("Work {n}")).unwrap(),
        version_count: n % 3,
        revision: Revision(1),
    }
}

impl Works {
    /// Work 1 with `title` and `details`, after the change from `revision`, when the works hold work 1 at revision 1.
    fn change(
        &self,
        id: MusicWorkId,
        revision: Revision,
        title: &WorkTitle,
        details: &WorkDetails,
    ) -> Result<MusicWork, AppError> {
        match self {
            Self::Failing(error) => Err(error()),
            Self::Count(total) if *total == 0 || id != work(1).id => Err(AppError::NotFound),
            Self::Count(_) if revision != Revision(1) => Err(AppError::PreconditionFailed),
            Self::Count(_) => Ok(MusicWork {
                summary: MusicWorkSummary {
                    title: title.clone(),
                    revision: Revision(2),
                    ..work(1)
                },
                details: details.clone(),
            }),
        }
    }
}

impl MusicWorkRepository for Works {
    fn list(&self, after: Option<MusicWorkId>, count: usize) -> PortFuture<'_, Vec<MusicWorkSummary>> {
        let result = match self {
            Self::Failing(error) => Err(error()),
            Self::Count(total) => Ok((1..=*total)
                .map(work)
                .filter(|work| after.is_none_or(|after| work.id > after))
                .take(count)
                .collect()),
        };
        Box::pin(async { result })
    }

    fn find(&self, id: MusicWorkId) -> PortFuture<'_, MusicWork> {
        let result = match self {
            Self::Failing(error) => Err(error()),
            Self::Count(total) => (1..=*total)
                .map(work)
                .find(|work| work.id == id)
                .map(|summary| MusicWork {
                    summary,
                    details: WorkDetails {
                        subtitle: Subtitle::parse("Subtitle").ok(),
                        ..WorkDetails::default()
                    },
                })
                .ok_or(AppError::NotFound),
        };
        Box::pin(async { result })
    }

    fn create<'a>(
        &'a self,
        new: &'a NewMusicWork,
        request: Option<&'a IdempotentRequest>,
        _: AuditEvent,
    ) -> PortFuture<'a, MusicWorkSummary> {
        let result = match self {
            Self::Failing(error) => Err(error()),
            Self::Count(_)
                if new
                    .version
                    .catalog_number
                    .is_some_and(|number| number.get() == common::TAKEN_NUMBER) =>
            {
                Err(AppError::CatalogNumberTaken)
            }
            Self::Count(_) if request.is_some_and(|request| request.key.as_str() == "used") => {
                Err(AppError::IdempotencyKeyReused)
            }
            Self::Count(_) => Ok(MusicWorkSummary {
                title: new.title.clone(),
                version_count: 1,
                ..work(1)
            }),
        };
        Box::pin(async { result })
    }

    fn update<'a>(
        &'a self,
        id: MusicWorkId,
        revision: Revision,
        title: &'a WorkTitle,
        details: &'a WorkDetails,
        _: AuditEvent,
    ) -> PortFuture<'a, MusicWork> {
        let result = self.change(id, revision, title, details);
        Box::pin(async { result })
    }

    fn delete(&self, id: MusicWorkId, _: AuditEvent) -> PortFuture<'_, ()> {
        let found = self.find(id);
        Box::pin(async { found.await.map(|_| ()) })
    }
}

fn contract() -> Value {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../openapi/bundled.json");
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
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
    totp: Arc<Totp>,
    google: Option<Arc<ProviderSignIn>>,
    sign_in_links: Option<Arc<SignInLinks>>,
    passkeys: Option<Arc<Passkeys>>,
    members: Arc<common::Members>,
    scores: Arc<common::Scores>,
    recent_versions: Arc<common::OpenedVersions>,
    cookie: String,
}

impl Checker {
    fn router(&self, works: Works) -> Router {
        let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("contract-web");
        std::fs::create_dir_all(&dir).unwrap();
        let state = AppState {
            probes: Vec::new(),
            music_works: Arc::new(works),
            versions: self.scores.clone(),
            people: Arc::new(common::People),
            score_files: self.scores.clone(),
            score_store: self.scores.clone(),
            search: Arc::new(common::Found),
            links: Arc::new(common::Links),
            recent_versions: self.recent_versions.clone(),
            identity: self.identity.clone(),
            totp: self.totp.clone(),
            membership: common::membership(&self.members),
            google: self.google.clone(),
            sign_in_links: self.sign_in_links.clone(),
            passkeys: self.passkeys.clone(),
            mfa: MfaPolicy::Required,
            clock: self.members.clone(),
            trusted_proxies: Arc::new([]),
        };
        router(state, &dir, &SecurityHeaders::default())
    }

    /// Sends `GET path` with the session cookie and checks the response against the operation of `template`.
    async fn get(&mut self, works: Works, template: &str, path: &str) -> (u16, Value) {
        let request = Request::get(path).header(header::COOKIE, &self.cookie);
        let (status, body, _) = self.call(works, template, request.body(Body::empty()).unwrap()).await;
        (status, body)
    }

    /// Sends `POST path` with the JSON `body`, and the session cookie once the member signed in.
    async fn post(&mut self, path: &str, body: &Value) -> (u16, Value, HeaderMap) {
        let request = Request::post(path).header(header::CONTENT_TYPE, "application/json");
        let request = if self.cookie.is_empty() {
            request
        } else {
            request.header(header::COOKIE, &self.cookie)
        };
        self.call(
            Works::Count(0),
            path,
            request.body(Body::from(body.to_string())).unwrap(),
        )
        .await
    }

    /// Sends `method path` as the signed-in member with `headers` and `body`, and checks the response against the
    /// operation of `template`.
    async fn write(
        &mut self,
        works: Works,
        (method, template, path): (&str, &str, &str),
        headers: &[(&str, &str)],
        body: &str,
    ) -> (u16, Value, HeaderMap) {
        let request = headers.iter().fold(
            Request::builder()
                .method(method)
                .uri(path)
                .header(header::COOKIE, &self.cookie),
            |request, (name, value)| request.header(*name, *value),
        );
        let request = request.body(Body::from(body.to_owned())).unwrap();
        self.call(works, template, request).await
    }

    /// Sends `request` and checks the response against the operation that `template` and its method document.
    async fn call(&mut self, works: Works, template: &str, request: Request<Body>) -> (u16, Value, HeaderMap) {
        let call = format!("{} {}", request.method(), request.uri());
        let operation = &self.contract["paths"][template][request.method().as_str().to_lowercase()];
        assert!(operation.is_object(), "the contract has no operation for {call}");
        self.called
            .insert(operation["operationId"].as_str().unwrap().to_owned());

        let response = self.router(works).oneshot(request).await.unwrap();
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
        if !content_type.ends_with("json") {
            return (
                status,
                Value::String(String::from_utf8_lossy(&bytes).into_owned()),
                headers,
            );
        }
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

/// Calls `authorizeApp` and `createAppSession` with each documented status, then lists music works with the App
/// session's bearer token.
async fn signs_the_app_in(checker: &mut Checker) {
    let authorize = "/api/v1/app-authorizations";
    let start = "/api/v1/app-sessions";
    let list = "/api/v1/music-works";
    let verifier = "v".repeat(43);
    let request = json!({ "code_challenge": common::challenge_of(&verifier) });

    let (status, invalid, _) = checker.post(authorize, &json!({ "code_challenge": "x" })).await;
    assert_eq!(
        (status, &invalid["errors"]),
        (422, &json!([{ "pointer": "/code_challenge", "code": "invalid" }]))
    );
    let (status, authorized, _) = checker.post(authorize, &request).await;
    assert_eq!(status, 201);
    let code = authorized["code"].as_str().unwrap();

    let (status, invalid, _) = checker.post(start, &json!({ "code": "x", "code_verifier": "y" })).await;
    assert_eq!(
        (status, &invalid["errors"]),
        (
            422,
            &json!([
                { "pointer": "/code", "code": "invalid" },
                { "pointer": "/code_verifier", "code": "invalid" },
            ])
        )
    );
    let wrong = json!({ "code": code, "code_verifier": "w".repeat(43) });
    assert_eq!(checker.post(start, &wrong).await.0, 401);
    let (_, authorized, _) = checker.post(authorize, &request).await;
    let exchange = json!({ "code": authorized["code"], "code_verifier": verifier });
    let (status, session, _) = checker.post(start, &exchange).await;
    assert_eq!(status, 201);
    assert_eq!(checker.post(start, &exchange).await.0, 401);

    let as_app = |token: &str| {
        Request::get(list)
            .header(header::AUTHORIZATION, format!("Bearer {token}"))
            .body(Body::empty())
            .unwrap()
    };
    let token = session["token"].as_str().unwrap();
    let (status, _, headers) = checker.call(Works::Count(1), list, as_app(token)).await;
    assert_eq!(
        (status, headers["selah-version"].to_str().unwrap()),
        (200, env!("CARGO_PKG_VERSION"))
    );
    let web_token = checker.cookie.split_once('=').unwrap().1.to_owned();
    let (status, _, headers) = checker.call(Works::Count(1), list, as_app(&web_token)).await;
    assert_eq!(status, 401);
    assert!(!headers.contains_key("selah-version"));

    let app_cookie = format!("{}={token}", common::SESSION_COOKIE);
    let web_cookie = std::mem::replace(&mut checker.cookie, app_cookie);
    assert_eq!(checker.post(authorize, &request).await.0, 401);
    checker.cookie = web_cookie;

    let sign_out = Request::delete("/api/v1/session")
        .header(header::AUTHORIZATION, format!("Bearer {token}"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(checker.call(Works::Count(0), "/api/v1/session", sign_out).await.0, 204);
    assert_eq!(checker.call(Works::Count(1), list, as_app(token)).await.0, 401);
}

/// Calls the Google sign-in operations: first without a Google configuration, then with one. Each request is
/// marked as sent from another site, as the browser marks the redirect back from Google.
async fn signs_in_with_google(checker: &mut Checker, google: Arc<ProviderSignIn>) {
    let providers = "/api/v1/sign-in-providers";
    let start = "/api/v1/sign-in/google";
    let callback = "/api/v1/sign-in/google/callback";
    let send = |path: &str, cookie: &str| {
        Request::get(path)
            .header(header::COOKIE, cookie)
            .header("sec-fetch-site", "cross-site")
            .body(Body::empty())
            .unwrap()
    };
    let location = |headers: &HeaderMap| headers[header::LOCATION].to_str().unwrap().to_owned();

    assert_eq!(
        checker.get(Works::Count(0), providers, providers).await,
        (200, json!({ "items": [] }))
    );
    let (status, _, headers) = checker.call(Works::Count(0), start, send(start, "")).await;
    assert_eq!((status, location(&headers)), (303, "/sign-in-failed".to_owned()));

    checker.google = Some(google);
    assert_eq!(
        checker.get(Works::Count(0), providers, providers).await,
        (200, json!({ "items": ["google"] }))
    );
    let (status, _, headers) = checker.call(Works::Count(0), start, send(start, "")).await;
    assert_eq!(status, 303);
    let (_, state) = location(&headers)
        .split_once("state=")
        .map(|(url, state)| (url.to_owned(), state.to_owned()))
        .unwrap();
    let [attempt, no_app] = set_cookies(&headers).try_into().unwrap();
    let (pair, attributes) = attempt.split_once("; ").unwrap();
    assert!(pair.starts_with("__Host-selah_sign_in="), "{attempt}");
    assert_eq!(attributes, "Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax");
    assert_eq!(no_app, NO_APP_SIGN_IN);

    let finish = format!(
        "{callback}?code={}&state={state}&scope=openid",
        common::CODE.replace(' ', "+")
    );
    let (status, _, headers) = checker.call(Works::Count(0), callback, send(&finish, "")).await;
    assert_eq!((status, location(&headers)), (303, "/sign-in-failed".to_owned()));
    let (status, _, headers) = checker.call(Works::Count(0), callback, send(&finish, pair)).await;
    assert_eq!((status, location(&headers)), (303, "/".to_owned()));
    let [cleared, no_app, session] = set_cookies(&headers).try_into().unwrap();
    assert_eq!(
        cleared,
        "__Host-selah_sign_in=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax"
    );
    assert_eq!(no_app, NO_APP_SIGN_IN);
    assert!(session.starts_with("__Host-selah_session="), "{session}");
    let (status, _, headers) = checker.call(Works::Count(0), callback, send(&finish, pair)).await;
    assert_eq!((status, location(&headers)), (303, "/sign-in-failed".to_owned()));

    signs_in_to_the_app_with_google(checker, send, location).await;
}

/// Starts signing in with Google with the App sign-in request of the Tauri App, and finishes on `/app-sign-in`.
async fn signs_in_to_the_app_with_google(
    checker: &mut Checker,
    send: impl Fn(&str, &str) -> Request<Body>,
    location: impl Fn(&HeaderMap) -> String,
) {
    let start = "/api/v1/sign-in/google";
    let callback = "/api/v1/sign-in/google/callback";
    let invalid = format!("{start}?code_challenge=x&state=s1");
    let (status, _, headers) = checker.call(Works::Count(0), start, send(&invalid, "")).await;
    assert_eq!((status, location(&headers)), (303, "/sign-in-failed".to_owned()));
    assert_eq!(set_cookies(&headers), Vec::<String>::new());

    let with_app = format!("{start}?code_challenge={APP_CHALLENGE}&state=s1");
    let (status, _, headers) = checker.call(Works::Count(0), start, send(&with_app, "")).await;
    assert_eq!(status, 303);
    let state = location(&headers).split_once("state=").unwrap().1.to_owned();
    let [attempt, app] = set_cookies(&headers).try_into().unwrap();
    assert_eq!(app, app_sign_in_cookie());
    let pairs = [&attempt, &app]
        .map(|cookie| cookie.split_once("; ").unwrap().0)
        .join("; ");

    let finish = format!("{callback}?code={}&state={state}", common::CODE.replace(' ', "+"));
    let (status, _, headers) = checker.call(Works::Count(0), callback, send(&finish, &pairs)).await;
    assert_eq!(
        (status, location(&headers)),
        (303, format!("/app-sign-in#code_challenge={APP_CHALLENGE}&state=s1"))
    );
    assert_eq!(set_cookies(&headers)[1], NO_APP_SIGN_IN);
}

const METHODS_PATH: &str = "/api/v1/sign-in-methods";
const LINKS_PATH: &str = "/api/v1/sign-in-links";
const LINK_SESSION_PATH: &str = "/api/v1/sign-in-links/session";

/// Calls `getSignInMethods` and the sign-in link operations as a deployment without SMTP answers them.
async fn offers_no_sign_in_link_without_smtp(checker: &mut Checker) {
    let links = checker.sign_in_links.take();
    let request = Request::get(METHODS_PATH).body(Body::empty()).unwrap();
    let (status, off, _) = checker.call(Works::Count(0), METHODS_PATH, request).await;
    assert_eq!((status, off), (200, json!({ "sign_in_link": false, "passkey": false })));
    let email = json!({ "email": common::EMAIL });
    assert_eq!(checker.post(LINKS_PATH, &email).await.0, 404);
    let token = json!({ "token": "0".repeat(64) });
    assert_eq!(checker.post(LINK_SESSION_PATH, &token).await.0, 404);
    checker.sign_in_links = links;
}

/// Calls `getSignInMethods`, `requestSignInLink` and `signInWithLink` with each documented status.
async fn signs_in_with_a_link(checker: &mut Checker) {
    offers_no_sign_in_link_without_smtp(checker).await;
    let links_path = LINKS_PATH;
    let session = LINK_SESSION_PATH;
    let links = checker.sign_in_links.clone().unwrap();
    let request = Request::get(METHODS_PATH).body(Body::empty()).unwrap();
    let (status, on, _) = checker.call(Works::Count(0), METHODS_PATH, request).await;
    assert_eq!((status, on), (200, json!({ "sign_in_link": true, "passkey": false })));
    let request = json!({ "email": common::EMAIL });
    let (status, ..) = checker.post(links_path, &json!({ "email": "x" })).await;
    assert_eq!(status, 422);
    let (status, _, headers) = checker.post(links_path, &request).await;
    assert_eq!(status, 202);
    let [cookie, _] = set_cookies(&headers).try_into().unwrap();
    let (pair, attributes) = cookie.split_once("; ").unwrap();
    assert!(pair.starts_with("__Host-selah_sign_in_attempt="), "{cookie}");
    assert_eq!(attributes, "Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax");
    let link = common::mail_latest(&checker.members, &links).await.unwrap();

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
    for _ in 0..4 {
        let (status, _, headers) = checker.post(links_path, &request).await;
        statuses.push(status);
        retry_after = headers.get(header::RETRY_AFTER).cloned();
    }
    assert_eq!(statuses, [202, 202, 202, 429]);
    assert_eq!(retry_after.unwrap(), "3600");
}

/// Requests a sign-in link with the App sign-in request of the Tauri App, and gets the request back with the session.
async fn signs_in_to_the_app_with_a_link(checker: &mut Checker) {
    let links = checker.sign_in_links.clone().unwrap();
    let invalid_app = json!({ "email": common::EMAIL, "app_sign_in": { "code_challenge": "x", "state": "s1" } });
    let (status, invalid, _) = checker.post(LINKS_PATH, &invalid_app).await;
    assert_eq!(
        (status, &invalid["errors"]),
        (422, &json!([{ "pointer": "/app_sign_in", "code": "invalid" }]))
    );
    let with_app = json!({ "email": common::EMAIL, "app_sign_in": { "code_challenge": APP_CHALLENGE, "state": "s1" } });
    let (status, _, headers) = checker.post(LINKS_PATH, &with_app).await;
    assert_eq!((status, &set_cookies(&headers)[1]), (202, &app_sign_in_cookie()));
    let link = common::mail_latest(&checker.members, &links).await.unwrap();
    let request = Request::post(LINK_SESSION_PATH)
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::COOKIE, pairs(&headers))
        .body(Body::from(json!({ "token": link }).to_string()))
        .unwrap();
    let (status, app, headers) = checker.call(Works::Count(0), LINK_SESSION_PATH, request).await;
    assert_eq!(
        (status, app),
        (200, json!({ "code_challenge": APP_CHALLENGE, "state": "s1" }))
    );
    assert_eq!(set_cookies(&headers)[2], NO_APP_SIGN_IN);
}

const TOTP_PATH: &str = "/api/v1/totp";
const ENROL_PATH: &str = "/api/v1/totp/enrolment";
const ACTIVATE_PATH: &str = "/api/v1/totp/activation";
const DEACTIVATE_PATH: &str = "/api/v1/totp/deactivation";
const RECOVERY_CODES_PATH: &str = "/api/v1/totp/recovery-codes";
const FINISH_PATH: &str = "/api/v1/session/totp";
const PENDING_COOKIE: &str = "__Host-selah_pending_sign_in";
const NO_PENDING: &str = "__Host-selah_pending_sign_in=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax";

fn code(raw: &str) -> Value {
    json!({ "code": raw })
}

/// The `name=value` pair of the cookie of a sign-in that waits for a code.
fn pending_pair(cookies: &[String]) -> String {
    let cookie = cookies
        .iter()
        .find(|cookie| cookie.starts_with(PENDING_COOKIE))
        .unwrap();
    let (pair, attributes) = cookie.split_once("; ").unwrap();
    assert_eq!(attributes, "Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax");
    assert!(!cookies.iter().any(|cookie| cookie.starts_with("__Host-selah_session")));
    pair.to_owned()
}

/// Enables TOTP, signs in with each method and a code, then disables TOTP. The session cookie of `checker` stays valid.
async fn enables_and_uses_totp(checker: &mut Checker, google: Arc<ProviderSignIn>) {
    let codes = enables_totp(checker).await;
    signs_in_with_a_code(checker, codes[0].as_str().unwrap()).await;
    needs_a_code_after_google_and_a_link(checker, google).await;
    manages_totp(checker).await;
    refuses_the_sixth_wrong_code(checker).await;
}

async fn enables_totp(checker: &mut Checker) -> Vec<Value> {
    let (status, off) = checker.get(Works::Count(0), TOTP_PATH, TOTP_PATH).await;
    assert_eq!(
        (status, off),
        (200, json!({ "enabled": false, "recovery_codes_left": 0 }))
    );
    assert_eq!(checker.post(ACTIVATE_PATH, &code("000001")).await.0, 404);
    assert_eq!(checker.post(DEACTIVATE_PATH, &code("000001")).await.0, 404);
    assert_eq!(checker.post(RECOVERY_CODES_PATH, &code("000001")).await.0, 404);
    assert_eq!(checker.post(ENROL_PATH, &Value::Null).await.0, 200);
    let (status, wrong, _) = checker.post(ACTIVATE_PATH, &code(common::WRONG_CODE)).await;
    assert_eq!(
        (status, &wrong["errors"]),
        (422, &json!([{ "pointer": "/code", "code": "invalid" }]))
    );
    assert_eq!(checker.post(ACTIVATE_PATH, &code("x")).await.0, 422);
    let (status, activated, _) = checker.post(ACTIVATE_PATH, &code("000001")).await;
    assert_eq!(status, 200);
    let (_, on) = checker.get(Works::Count(0), TOTP_PATH, TOTP_PATH).await;
    assert_eq!(on, json!({ "enabled": true, "recovery_codes_left": 10 }));
    assert_eq!(checker.post(ENROL_PATH, &Value::Null).await.0, 404);
    activated["codes"].as_array().unwrap().clone()
}

/// Sends `finishSignIn` with only the cookie `pair`.
async fn finish(checker: &mut Checker, pair: &str, body: &Value) -> (u16, Value, HeaderMap) {
    let session = std::mem::replace(&mut checker.cookie, pair.to_owned());
    let response = checker.post(FINISH_PATH, body).await;
    checker.cookie = session;
    response
}

async fn signs_in_with_a_code(checker: &mut Checker, recovery_code: &str) {
    let list = "/api/v1/music-works";
    let password = json!({ "email": common::EMAIL, "password": common::PASSWORD });
    checker.identity = common::identity(&checker.members);
    for (used, left) in [("000002", 10), (recovery_code, 9)] {
        let (status, _, headers) = checker.post("/api/v1/session", &password).await;
        assert_eq!(status, 202);
        let pending = pending_pair(&set_cookies(&headers));

        let session = std::mem::replace(&mut checker.cookie, pending.clone());
        assert_eq!(checker.get(Works::Count(0), list, list).await.0, 401);
        checker.cookie = session;

        assert_eq!(
            finish(checker, &pending, &code("000001")).await.0,
            422,
            "a used time step"
        );
        let (status, finished, headers) = finish(checker, &pending, &code(used)).await;
        assert_eq!((status, finished), (200, json!({ "recovery_codes_left": left })));
        let [session, no_pending] = set_cookies(&headers).try_into().unwrap();
        assert!(session.starts_with("__Host-selah_session="), "{session}");
        assert_eq!(no_pending, NO_PENDING);
        assert_eq!(finish(checker, &pending, &code("000009")).await.0, 401);
    }
    assert_eq!(finish(checker, "other=1", &code("000009")).await.0, 401);
}

async fn needs_a_code_after_google_and_a_link(checker: &mut Checker, google: Arc<ProviderSignIn>) {
    checker.google = Some(google);
    let app = format!("?code_challenge={APP_CHALLENGE}&state=s1");
    let app_page = format!("/app-sign-in#code_challenge={APP_CHALLENGE}&state=s1&totp");
    for (query, page) in [("", "/#totp"), (app.as_str(), app_page.as_str())] {
        let headers = signs_in_at_google(checker, query).await;
        assert_eq!(headers[header::LOCATION], page);
        pending_pair(&set_cookies(&headers));
    }

    let links = common::sign_in_links(&checker.members);
    checker.sign_in_links = Some(links.clone());
    let app = json!({ "code_challenge": APP_CHALLENGE, "state": "s1" });
    for (request, pending) in [
        (json!({ "email": common::EMAIL }), json!({})),
        (
            json!({ "email": common::EMAIL, "app_sign_in": app }),
            json!({ "app_sign_in": app }),
        ),
    ] {
        let (_, _, headers) = checker.post(LINKS_PATH, &request).await;
        let link = common::mail_latest(&checker.members, &links).await.unwrap();
        let request = Request::post(LINK_SESSION_PATH)
            .header(header::CONTENT_TYPE, "application/json")
            .header(header::COOKIE, pairs(&headers))
            .body(Body::from(json!({ "token": link }).to_string()))
            .unwrap();
        let (status, body, headers) = checker.call(Works::Count(0), LINK_SESSION_PATH, request).await;
        assert_eq!((status, body), (202, pending));
        pending_pair(&set_cookies(&headers));
    }
}

/// The headers of the Google callback after a sign-in that started with `query`.
async fn signs_in_at_google(checker: &mut Checker, query: &str) -> HeaderMap {
    let start = "/api/v1/sign-in/google";
    let request = Request::get(format!("{start}{query}")).body(Body::empty()).unwrap();
    let (_, _, headers) = checker.call(Works::Count(0), start, request).await;
    let state = headers[header::LOCATION]
        .to_str()
        .unwrap()
        .split_once("state=")
        .unwrap()
        .1
        .to_owned();
    let callback = "/api/v1/sign-in/google/callback";
    let uri = format!("{callback}?code={}&state={state}", common::CODE.replace(' ', "%20"));
    let request = Request::get(uri)
        .header(header::COOKIE, pairs(&headers))
        .body(Body::empty())
        .unwrap();
    let (status, _, headers) = checker.call(Works::Count(0), callback, request).await;
    assert_eq!(status, 303);
    headers
}

/// The `Cookie` header with the cookies that `headers` set.
fn pairs(headers: &HeaderMap) -> String {
    set_cookies(headers)
        .iter()
        .map(|cookie| cookie.split_once("; ").unwrap().0.to_owned())
        .collect::<Vec<_>>()
        .join("; ")
}

async fn manages_totp(checker: &mut Checker) {
    let (status, regenerated, _) = checker.post(RECOVERY_CODES_PATH, &code("000003")).await;
    assert_eq!((status, regenerated["codes"].as_array().unwrap().len()), (200, 10));
    assert_eq!(checker.post(DEACTIVATE_PATH, &code("000003")).await.0, 422);
    let recovery_code = regenerated["codes"][0].as_str().unwrap().to_uppercase();
    assert_eq!(checker.post(DEACTIVATE_PATH, &code(&recovery_code)).await.0, 204);
}

async fn refuses_the_sixth_wrong_code(checker: &mut Checker) {
    checker.totp = common::totp(&checker.members);
    checker.post(ENROL_PATH, &Value::Null).await;
    let mut statuses = Vec::new();
    let mut retry_after = None;
    for _ in 0..6 {
        let (status, _, headers) = checker.post(ACTIVATE_PATH, &code(common::WRONG_CODE)).await;
        statuses.push(status);
        retry_after = headers.get(header::RETRY_AFTER).cloned();
    }
    assert_eq!(statuses, [422, 422, 422, 422, 422, 429]);
    assert_eq!(retry_after.unwrap(), "900");
}

const PASSKEYS: &str = "/api/v1/passkeys";
const REGISTRATION: &str = "/api/v1/passkeys/registration";
const PASSKEY: &str = "/api/v1/passkeys/{id}";
const PASSKEY_SIGN_IN: &str = "/api/v1/sign-in/passkey";
const PASSKEY_SESSION: &str = "/api/v1/session/passkey";
const NO_PASSKEY_ATTEMPT: &str = "__Host-selah_passkey=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax";

impl Checker {
    /// Sends `DELETE` for the passkey with the credential ID `credential`.
    async fn remove_passkey(&mut self, credential: u128) -> u16 {
        let path = format!("{PASSKEYS}/{}", Uuid::from_u128(credential));
        self.write(Works::Count(0), ("DELETE", PASSKEY, &path), &[], "").await.0
    }

    /// Starts an attempt at `path`, and then sends `answer` to `finish` with the cookie of the attempt.
    async fn answer_passkey(
        &mut self,
        path: &str,
        body: &Value,
        finish: &str,
        answer: &Value,
    ) -> (u16, Value, HeaderMap) {
        let (status, started, headers) = self.post(path, body).await;
        assert_eq!(status, 200);
        assert!(started["options"].is_object());
        let [cookie] = set_cookies(&headers).try_into().unwrap();
        let (pair, attributes) = cookie.split_once("; ").unwrap();
        assert!(pair.starts_with("__Host-selah_passkey="), "{cookie}");
        assert_eq!(attributes, "Path=/; Max-Age=300; Secure; HttpOnly; SameSite=Lax");
        let with_attempt = format!("{}; {pair}", self.cookie);
        let session = std::mem::replace(&mut self.cookie, with_attempt);
        let response = self.post(finish, answer).await;
        let (repeated, ..) = self.post(finish, answer).await;
        assert!([401, 422].contains(&repeated), "an answer works once");
        self.cookie = session;
        response
    }
}

async fn uses_passkeys(checker: &mut Checker) {
    offers_no_passkey_without_a_domain(checker).await;
    checker.passkeys = Some(common::passkeys(&checker.members));
    registers_a_passkey(checker).await;
    signs_in_with_a_passkey(checker).await;
    removes_a_passkey(checker).await;
}

async fn offers_no_passkey_without_a_domain(checker: &mut Checker) {
    let answer = common::passkey_answer("registration", 7);
    assert_eq!(checker.get(Works::Count(0), PASSKEYS, PASSKEYS).await.0, 404);
    assert_eq!(checker.post(REGISTRATION, &json!({ "name": "Tablet" })).await.0, 404);
    assert_eq!(checker.post(PASSKEYS, &answer).await.0, 404);
    assert_eq!(checker.remove_passkey(7).await, 404);
    assert_eq!(checker.post(PASSKEY_SIGN_IN, &Value::Null).await.0, 404);
    assert_eq!(checker.post(PASSKEY_SESSION, &answer).await.0, 404);
}

async fn registers_a_passkey(checker: &mut Checker) {
    let request = Request::get(METHODS_PATH).body(Body::empty()).unwrap();
    let (_, methods, _) = checker.call(Works::Count(0), METHODS_PATH, request).await;
    assert_eq!(methods["passkey"], json!(true));
    assert_eq!(
        checker.get(Works::Count(0), PASSKEYS, PASSKEYS).await,
        (200, json!({ "items": [] }))
    );
    let (status, invalid, _) = checker.post(REGISTRATION, &json!({ "name": " " })).await;
    assert_eq!(
        (status, &invalid["errors"]),
        (422, &json!([{ "pointer": "/name", "code": "invalid" }]))
    );

    let name = json!({ "name": "Tablet" });
    let answer = common::passkey_answer("registration", 7);
    let refused = json!([{ "pointer": "/credential", "code": "invalid" }]);
    let (status, no_attempt, _) = checker.post(PASSKEYS, &answer).await;
    assert_eq!((status, &no_attempt["errors"]), (422, &refused));
    let wrong = common::passkey_answer("sign-in", 7);
    let (status, failed, _) = checker.answer_passkey(REGISTRATION, &name, PASSKEYS, &wrong).await;
    assert_eq!((status, &failed["errors"]), (422, &refused));
    let (status, _, headers) = checker.answer_passkey(REGISTRATION, &name, PASSKEYS, &answer).await;
    assert_eq!(
        (status, set_cookies(&headers)),
        (204, vec![NO_PASSKEY_ATTEMPT.to_owned()])
    );
    let (status, ..) = checker.answer_passkey(REGISTRATION, &name, PASSKEYS, &answer).await;
    assert_eq!(status, 409);

    let (_, listed) = checker.get(Works::Count(0), PASSKEYS, PASSKEYS).await;
    let passkey = json!({
        "id": Uuid::from_u128(7), "name": "Tablet", "created_at": "1971-01-01T00:00:00Z", "last_used_at": null,
    });
    assert_eq!(listed, json!({ "items": [passkey] }));
}

async fn signs_in_with_a_passkey(checker: &mut Checker) {
    let member = std::mem::take(&mut checker.cookie);
    let answer = common::passkey_answer("sign-in", 7);
    assert_eq!(checker.post(PASSKEY_SESSION, &answer).await.0, 401);
    let unknown = common::passkey_answer("sign-in", 8);
    let (status, ..) = checker
        .answer_passkey(PASSKEY_SIGN_IN, &Value::Null, PASSKEY_SESSION, &unknown)
        .await;
    assert_eq!(status, 401);
    let (status, _, headers) = checker
        .answer_passkey(PASSKEY_SIGN_IN, &Value::Null, PASSKEY_SESSION, &answer)
        .await;
    assert_eq!(status, 204);
    let [session, no_attempt] = set_cookies(&headers).try_into().unwrap();
    assert!(session.starts_with("__Host-selah_session="), "{session}");
    assert_eq!(no_attempt, NO_PASSKEY_ATTEMPT);

    session.split_once("; ").unwrap().0.clone_into(&mut checker.cookie);
    let (status, listed) = checker.get(Works::Count(0), PASSKEYS, PASSKEYS).await;
    assert_eq!(
        (status, &listed["items"][0]["last_used_at"]),
        (200, &json!("1971-01-01T00:00:00Z"))
    );
    checker.cookie = member;
}

async fn removes_a_passkey(checker: &mut Checker) {
    assert_eq!(checker.remove_passkey(7).await, 409, "the last way to sign in");
    let name = json!({ "name": "Phone" });
    let answer = common::passkey_answer("registration", 8);
    checker.answer_passkey(REGISTRATION, &name, PASSKEYS, &answer).await;
    assert_eq!(checker.remove_passkey(7).await, 204);
    assert_eq!(checker.remove_passkey(7).await, 404);
    let not_an_id = format!("{PASSKEYS}/x");
    let (status, ..) = checker
        .write(Works::Count(0), ("DELETE", PASSKEY, &not_an_id), &[], "")
        .await;
    assert_eq!(status, 404);
}

/// Calls `createMusicWork`, `updateMusicWork` and `getMusicWork` with the statuses that only they return.
async fn creates_and_updates_a_music_work(checker: &mut Checker) {
    let list = "/api/v1/music-works";
    let json = ("content-type", "application/json");
    let create = ("POST", list, list);
    let (status, created, headers) = checker
        .write(
            Works::Count(0),
            create,
            &[json, ("idempotency-key", "k1")],
            r#"{"title":"One"}"#,
        )
        .await;
    assert_eq!(
        (status, &created["title"], &created["revision"]),
        (201, &json!("One"), &json!(1))
    );
    assert_eq!(headers[header::ETAG], "\"1\"");
    let (status, ..) = checker.write(Works::Count(0), create, &[json], r#"{"title":""}"#).await;
    assert_eq!(status, 422);
    let cross_site = [json, ("sec-fetch-site", "cross-site")];
    let (status, ..) = checker
        .write(Works::Count(0), create, &cross_site, r#"{"title":"One"}"#)
        .await;
    assert_eq!(status, 403);

    creates_a_music_work_with_its_version(checker, create).await;

    let id = Uuid::from_u128(1);
    let path = format!("{list}/{id}");
    let update = ("PATCH", "/api/v1/music-works/{id}", path.as_str());
    let merge_patch = ("content-type", "application/merge-patch+json");
    let title = r#"{"title":"Two"}"#;
    let (status, updated, headers) = checker
        .write(Works::Count(1), update, &[merge_patch, ("if-match", "\"1\"")], title)
        .await;
    assert_eq!(
        (status, &updated["title"], &updated["revision"]),
        (200, &json!("Two"), &json!(2))
    );
    assert_eq!(headers[header::ETAG], "\"2\"");
    assert_eq!(updated["subtitle"], json!("Subtitle"));
    changes_the_details_of_a_music_work(checker, update).await;
    for (if_match, expected) in [(None, 428), (Some("\"2\""), 412), (Some("W/\"1\""), 412)] {
        let headers: Vec<_> = [Some(merge_patch), if_match.map(|value| ("if-match", value))]
            .into_iter()
            .flatten()
            .collect();
        let (status, ..) = checker.write(Works::Count(1), update, &headers, title).await;
        assert_eq!(status, expected, "{if_match:?}");
    }
    let (status, ..) = checker
        .write(Works::Count(0), update, &[merge_patch, ("if-match", "\"1\"")], title)
        .await;
    assert_eq!(status, 404);

    let one = "/api/v1/music-works/{id}";
    let (status, read) = checker.get(Works::Count(1), one, &path).await;
    assert_eq!((status, &read["revision"]), (200, &json!(1)));
    assert_eq!(checker.get(Works::Count(0), one, &path).await.0, 404);
    assert_eq!(checker.get(Works::Count(0), one, &format!("{list}/x")).await.0, 404);
}

/// Calls `createMusicWork` with every field, and with errors in the work and in its version.
async fn creates_a_music_work_with_its_version(checker: &mut Checker, create: (&str, &str, &str)) {
    let json = ("content-type", "application/json");
    let full = json!({
        "title": "One", "subtitle": "Sub", "year": 1779, "background": "B", "interpretation": "I",
        "version": { "catalog_number": 9, "kind": "arrangement", "language": "en", "lyrics": [section("V1", "Text")] },
    });
    let (status, ..) = checker.write(Works::Count(0), create, &[json], &full.to_string()).await;
    assert_eq!(status, 201);
    let taken = json!({ "title": "One", "version": { "catalog_number": common::TAKEN_NUMBER } });
    let invalid = json!({ "title": " ", "year": 0, "version": { "bpm": 1, "lyrics": [section("", "Text")] } });
    let errors = |errors: &[(&str, &str)]| {
        json!(
            errors
                .iter()
                .map(|(pointer, code)| json!({ "pointer": pointer, "code": code }))
                .collect::<Vec<_>>()
        )
    };
    for (key, body, expected) in [
        ("k2", taken, errors(&[("/version/catalog_number", "taken")])),
        (
            "k2",
            invalid,
            errors(&[
                ("/title", "invalid"),
                ("/year", "invalid"),
                ("/version/bpm", "invalid"),
                ("/version/lyrics/0/label", "invalid"),
            ]),
        ),
        (
            "used",
            json!({ "title": "One" }),
            errors(&[("idempotency-key", "reused")]),
        ),
    ] {
        let headers = [json, ("idempotency-key", key)];
        let (status, problem, _) = checker
            .write(Works::Count(0), create, &headers, &body.to_string())
            .await;
        assert_eq!((status, &problem["errors"]), (422, &expected));
    }
}

/// Calls `deleteMusicWork` with each status that only it returns.
async fn deletes_a_music_work(checker: &mut Checker) {
    let path = format!("/api/v1/music-works/{}", Uuid::from_u128(1));
    let delete = ("DELETE", "/api/v1/music-works/{id}", path.as_str());
    assert_eq!(checker.write(Works::Count(1), delete, &[], "").await.0, 204);
    assert_eq!(checker.write(Works::Count(0), delete, &[], "").await.0, 404);
    checker.members.viewer.store(true, Ordering::Relaxed);
    assert_eq!(checker.write(Works::Count(1), delete, &[], "").await.0, 403);
    checker.members.viewer.store(false, Ordering::Relaxed);
}

/// Calls `createVersion` and `deleteVersion` with each status that only they return.
async fn creates_and_deletes_a_version(checker: &mut Checker) {
    let template = "/api/v1/music-works/{id}/versions";
    let path = |n| format!("/api/v1/music-works/{}/versions", Uuid::from_u128(n));
    let json = ("content-type", "application/json");
    let (work, missing) = (path(1), path(2));
    let create = ("POST", template, work.as_str());
    let body = r#"{"catalog_number":12,"kind":"arrangement","bpm":72}"#;
    let (status, created, headers) = checker
        .write(Works::Count(1), create, &[json, ("idempotency-key", "k1")], body)
        .await;
    assert_eq!(
        (status, &created["catalog_number"], &created["music_work"]["title"]),
        (201, &json!(12), &json!("Work 1"))
    );
    assert_eq!(headers[header::ETAG], "\"1\"");
    let created = format!("/api/v1/versions/{}", common::VERSION.as_uuid());
    assert_eq!(headers[header::LOCATION], created.as_str());
    let taken = json!({ "catalog_number": common::TAKEN_NUMBER }).to_string();
    for (body, expected) in [(taken.as_str(), 422), (r#"{"bpm":1}"#, 422), ("{", 400)] {
        assert_eq!(
            checker.write(Works::Count(1), create, &[json], body).await.0,
            expected,
            "{body}"
        );
    }
    let to_missing = ("POST", template, missing.as_str());
    assert_eq!(checker.write(Works::Count(1), to_missing, &[json], "{}").await.0, 404);

    let of = |id: Uuid| format!("/api/v1/versions/{id}");
    let (other, only, missing) = (
        of(common::VERSION.as_uuid()),
        of(common::ONLY_VERSION.as_uuid()),
        of(Uuid::nil()),
    );
    let one = "/api/v1/versions/{id}";
    for (path, expected) in [(&other, 204), (&only, 409), (&missing, 404)] {
        assert_eq!(
            checker.write(Works::Count(1), ("DELETE", one, path), &[], "").await.0,
            expected
        );
    }
    checker.members.viewer.store(true, Ordering::Relaxed);
    assert_eq!(checker.write(Works::Count(1), create, &[json], "{}").await.0, 403);
    assert_eq!(
        checker.write(Works::Count(1), ("DELETE", one, &other), &[], "").await.0,
        403
    );
    checker.members.viewer.store(false, Ordering::Relaxed);
}

const INVITATIONS: &str = "/api/v1/invitations";
const REAUTHENTICATION: &str = "/api/v1/reauthentication";
const RECENT: &str = "/api/v1/recent-authentication";
const WITH_PASSWORD: &str = "/api/v1/reauthentication/password";
const PASSKEY_CHALLENGE: &str = "/api/v1/reauthentication/passkey-challenge";
const WITH_PASSKEY: &str = "/api/v1/reauthentication/passkey";
const WITH_APP: &str = "/api/v1/reauthentication/app";

impl Checker {
    /// Whether the member can do a sensitive operation. Afterwards, their last verification is too long ago again.
    async fn takes_verification(&mut self) -> bool {
        let (status, _) = self.get(Works::Count(0), RECENT, RECENT).await;
        self.members.needs_reauthentication.store(true, Ordering::Relaxed);
        status == 204
    }
}

/// Verifies the member again with each method and each documented status. The member has a password and one passkey.
async fn reauthenticates(checker: &mut Checker) {
    checker.identity = common::identity(&checker.members);
    checker.totp = common::totp(&checker.members);
    assert!(checker.takes_verification().await, "a new session");
    assert!(!checker.takes_verification().await);
    let methods = json!({ "passkey": true, "password": true, "code": false });
    let (status, body) = checker.get(Works::Count(0), REAUTHENTICATION, REAUTHENTICATION).await;
    assert_eq!((status, body), (200, methods));

    reauthenticates_with_a_passkey(checker).await;
    reauthenticates_the_app(checker).await;
    reauthenticates_with_a_password(checker).await;
    limits_wrong_passwords(checker).await;
    checker.members.needs_reauthentication.store(false, Ordering::Relaxed);
}

async fn reauthenticates_with_a_passkey(checker: &mut Checker) {
    let answer = common::passkey_answer("sign-in", 8);
    assert_eq!(checker.post(WITH_PASSKEY, &answer).await.0, 422, "no attempt");
    for (credential, expected) in [(9, 422), (8, 204)] {
        let answer = common::passkey_answer("sign-in", credential);
        let (status, _, headers) = checker.post(PASSKEY_CHALLENGE, &Value::Null).await;
        assert_eq!(status, 200);
        let cookie = pairs(&headers);
        assert!(cookie.starts_with("__Host-selah_passkey_reauthentication="), "{cookie}");
        let with_attempt = format!("{}; {cookie}", checker.cookie);
        let session = std::mem::replace(&mut checker.cookie, with_attempt);
        let (status, ..) = checker.post(WITH_PASSKEY, &answer).await;
        assert_eq!(status, expected);
        assert_eq!(checker.post(WITH_PASSKEY, &answer).await.0, 422, "an answer works once");
        checker.cookie = session;
        assert_eq!(checker.takes_verification().await, expected == 204);
    }

    let passkeys = checker.passkeys.take();
    let (_, methods) = checker.get(Works::Count(0), REAUTHENTICATION, REAUTHENTICATION).await;
    assert_eq!(methods["passkey"], json!(false));
    assert_eq!(checker.post(PASSKEY_CHALLENGE, &Value::Null).await.0, 404);
    assert_eq!(checker.post(WITH_PASSKEY, &answer).await.0, 404);
    checker.passkeys = passkeys;
}

async fn reauthenticates_the_app(checker: &mut Checker) {
    let verifier = "v".repeat(43);
    let request = json!({ "code_challenge": common::challenge_of(&verifier) });
    let (_, authorized, _) = checker.post("/api/v1/app-authorizations", &request).await;
    let exchange = json!({ "code": authorized["code"], "code_verifier": verifier });
    assert_eq!(checker.post(WITH_APP, &exchange).await.0, 204);
    assert!(checker.takes_verification().await);
    let (status, used, _) = checker.post(WITH_APP, &exchange).await;
    assert_eq!(
        (status, &used["errors"]),
        (422, &json!([{ "pointer": "/code", "code": "invalid" }]))
    );
    assert!(!checker.takes_verification().await);
}

async fn reauthenticates_with_a_password(checker: &mut Checker) {
    let right = json!({ "password": common::PASSWORD });
    assert_eq!(checker.post(WITH_PASSWORD, &right).await.0, 204);
    assert!(checker.takes_verification().await);
    let (status, invalid, _) = checker
        .post(WITH_PASSWORD, &json!({ "password": "short", "code": "x" }))
        .await;
    let errors = json!([{ "pointer": "/password", "code": "invalid" }, { "pointer": "/code", "code": "invalid" }]);
    assert_eq!((status, &invalid["errors"]), (422, &errors));

    checker.members.needs_reauthentication.store(false, Ordering::Relaxed);
    checker.post(ENROL_PATH, &Value::Null).await;
    checker.post(ACTIVATE_PATH, &code("000001")).await;
    checker.members.needs_reauthentication.store(true, Ordering::Relaxed);
    let (status, no_code, _) = checker.post(WITH_PASSWORD, &right).await;
    assert_eq!(
        (status, &no_code["errors"]),
        (422, &json!([{ "pointer": "/code", "code": "invalid" }]))
    );
    assert!(!checker.takes_verification().await);
    let with_code = json!({ "password": common::PASSWORD, "code": "000002" });
    assert_eq!(checker.post(WITH_PASSWORD, &with_code).await.0, 204);
    assert!(checker.takes_verification().await);
    checker.members.needs_reauthentication.store(false, Ordering::Relaxed);
    assert_eq!(checker.post(DEACTIVATE_PATH, &code("000003")).await.0, 204);
    checker.members.needs_reauthentication.store(true, Ordering::Relaxed);
}

/// A wrong password counts as a failed sign-in of the member's email.
async fn limits_wrong_passwords(checker: &mut Checker) {
    let right = json!({ "password": common::PASSWORD });
    let wrong = json!({ "password": "an incorrect password" });
    for _ in 0..5 {
        let (status, problem, _) = checker.post(WITH_PASSWORD, &wrong).await;
        assert_eq!(
            (status, &problem["errors"]),
            (422, &json!([{ "pointer": "/password", "code": "invalid" }]))
        );
    }
    let (status, _, headers) = checker.post(WITH_PASSWORD, &right).await;
    assert_eq!((status, headers[header::RETRY_AFTER].to_str().unwrap()), (429, "900"));
    let sign_in = json!({ "email": common::EMAIL, "password": common::PASSWORD });
    assert_eq!(
        checker.post("/api/v1/session", &sign_in).await.0,
        429,
        "one limit for both"
    );
}

const HELD: &str = "/api/v1/held-invitation";
const ACCEPT: &str = "/api/v1/invitation-acceptances";

impl Checker {
    /// Sends the `POST` of `/api/v1/invitations/{id}/<action>`.
    async fn change_invitation(&mut self, id: &str, action: &str) -> (u16, Value) {
        let template = format!("{INVITATIONS}/{{id}}/{action}");
        let path = format!("{INVITATIONS}/{id}/{action}");
        let (status, body, _) = self.write(Works::Count(0), ("POST", &template, &path), &[], "").await;
        (status, body)
    }

    async fn reset_mfa(&mut self, member: &str) -> u16 {
        let template = "/api/v1/members/{id}/mfa-reset";
        let path = format!("/api/v1/members/{member}/mfa-reset");
        self.write(Works::Count(0), ("POST", template, &path), &[], "").await.0
    }
}

/// Calls the operations of members and invitations as an administrator, with each status that only they return.
async fn invites_a_member(checker: &mut Checker) {
    let members = "/api/v1/members";
    let (status, listed) = checker.get(Works::Count(0), members, members).await;
    assert_eq!(status, 200);
    let member = &listed["items"][0];
    assert_eq!(
        (&member["email"], &member["role"], &member["status"]),
        (&json!(common::EMAIL), &json!("administrator"), &json!("active"))
    );
    let invalid = format!("{members}?limit=0");
    assert_eq!(checker.get(Works::Count(0), members, &invalid).await.0, 422);

    let new = json!({ "email": "new@example.org", "role": "editor" });
    let (status, invited, _) = checker.post(INVITATIONS, &new).await;
    assert_eq!(status, 201);
    assert_eq!(
        invited,
        json!({
            "id": Uuid::from_u128(1),
            "email": "new@example.org",
            "role": "editor",
            "status": "pending",
            "expires_at": "1971-01-08T00:00:00Z",
            "mail": "queued",
        })
    );
    let taken = json!({ "email": common::EMAIL, "role": "viewer" });
    let (status, conflict, _) = checker.post(INVITATIONS, &taken).await;
    assert_eq!((status, &conflict["type"]), (409, &json!("/problems/conflict")));
    let (status, invalid, _) = checker
        .post(INVITATIONS, &json!({ "email": "x", "role": "owner" }))
        .await;
    assert_eq!(
        (status, &invalid["errors"]),
        (
            422,
            &json!([
                { "pointer": "/email", "code": "invalid" },
                { "pointer": "/role", "code": "invalid" },
            ])
        )
    );

    let other = json!({ "email": "other@example.org", "role": "viewer" });
    assert_eq!(checker.post(INVITATIONS, &other).await.0, 201);
    let (status, first) = checker
        .get(Works::Count(0), INVITATIONS, &format!("{INVITATIONS}?limit=1"))
        .await;
    assert_eq!(
        (status, &first["items"][0]["email"]),
        (200, &json!("other@example.org"))
    );
    let cursor = first["next_cursor"].as_str().unwrap();
    let (_, second) = checker
        .get(Works::Count(0), INVITATIONS, &format!("{INVITATIONS}?cursor={cursor}"))
        .await;
    assert_eq!(
        (&second["items"], &second["next_cursor"]),
        (&json!([invited]), &Value::Null)
    );
}

/// Calls the operations of the invitation `1` and of its link until the invitation is accepted.
async fn accepts_an_invitation(checker: &mut Checker) {
    let id = Uuid::from_u128(1).to_string();
    assert_eq!(checker.change_invitation(&id, "mail").await.0, 204);
    let (status, link) = checker.change_invitation(&id, "link").await;
    assert_eq!(status, 201);

    let cookie = std::mem::take(&mut checker.cookie);
    let (status, held, _) = checker.post(HELD, &link).await;
    assert_eq!(
        (status, held),
        (200, json!({ "email": "new@example.org", "status": "pending" }))
    );
    assert_eq!(checker.post(HELD, &json!({ "token": "x" })).await.0, 422);
    assert_eq!(checker.post(HELD, &json!({ "token": "f".repeat(64) })).await.0, 404);

    let acceptance = json!({ "token": link["token"], "display_name": "New", "password": common::PASSWORD });
    let (status, invalid, _) = checker
        .post(
            ACCEPT,
            &json!({ "token": "x", "display_name": " ", "password": "short" }),
        )
        .await;
    assert_eq!(
        (status, &invalid["errors"]),
        (
            422,
            &json!([
                { "pointer": "/token", "code": "invalid" },
                { "pointer": "/display_name", "code": "invalid" },
                { "pointer": "/password", "code": "invalid" },
            ])
        )
    );
    assert_eq!(checker.post(ACCEPT, &acceptance).await.0, 204);
    assert_eq!(checker.post(ACCEPT, &acceptance).await.0, 404);
    assert_eq!(checker.post(HELD, &link).await.1["status"], json!("accepted"));
    checker.cookie = cookie;
}

/// Revokes the invitation `2`, and then calls each change of it and of an unknown invitation.
async fn revokes_an_invitation(checker: &mut Checker) {
    let other = Uuid::from_u128(2).to_string();
    assert_eq!(checker.change_invitation(&other, "revocation").await.0, 204);
    for action in ["revocation", "mail", "link"] {
        assert_eq!(checker.change_invitation(&other, action).await.0, 404, "{action}");
        assert_eq!(checker.change_invitation("x", action).await.0, 404, "{action}");
    }
}

/// Calls the operations of members and invitations as a viewer.
async fn hides_invitations_from_a_viewer(checker: &mut Checker) {
    let members = "/api/v1/members";
    checker.members.viewer.store(true, Ordering::Relaxed);
    let (status, listed) = checker.get(Works::Count(0), members, members).await;
    assert_eq!((status, &listed["items"][0]["email"]), (200, &Value::Null));
    assert_eq!(checker.get(Works::Count(0), INVITATIONS, INVITATIONS).await.0, 404);
    let new = json!({ "email": "third@example.org", "role": "viewer" });
    assert_eq!(checker.post(INVITATIONS, &new).await.0, 403);
    for action in ["revocation", "mail", "link"] {
        let id = Uuid::from_u128(1).to_string();
        assert_eq!(checker.change_invitation(&id, action).await.0, 404, "{action}");
    }
    checker.members.viewer.store(false, Ordering::Relaxed);
}

/// Calls `resetMemberMfa` for another member, for the administrator's own account, for unknown members and as a viewer.
async fn resets_the_mfa_of_a_member(checker: &mut Checker) {
    let [own, other, unknown] = [1, 2, 9].map(|id| Uuid::from_u128(id).to_string());
    for (id, expected) in [(other.as_str(), 204), (&own, 403), (&unknown, 404), ("not-a-uuid", 404)] {
        assert_eq!(checker.reset_mfa(id).await, expected, "{id}");
    }
    checker.members.viewer.store(true, Ordering::Relaxed);
    assert_eq!(checker.reset_mfa(&other).await, 403);
    checker.members.viewer.store(false, Ordering::Relaxed);
}

/// Calls `updateMusicWork` with each detail set, cleared and invalid, and as a viewer.
async fn changes_the_details_of_a_music_work(checker: &mut Checker, update: (&str, &str, &str)) {
    let headers = [("content-type", "application/merge-patch+json"), ("if-match", "\"1\"")];
    let details = json!({
        "subtitle": "Cafe\u{301}", "year": 1779, "background": "<b>One</b>\n\nTwo", "interpretation": "Three",
    });
    let (status, updated, _) = checker
        .write(Works::Count(1), update, &headers, &details.to_string())
        .await;
    assert_eq!((status, &updated["title"]), (200, &json!("Work 1")));
    assert_eq!(updated["subtitle"], json!("Caf\u{e9}"));
    for field in ["year", "background", "interpretation"] {
        assert_eq!(updated[field], details[field]);
    }
    let (status, cleared, _) = checker
        .write(Works::Count(1), update, &headers, r#"{"subtitle":null}"#)
        .await;
    assert_eq!((status, &cleared["subtitle"]), (200, &Value::Null));

    let long = "恩".repeat(10_001);
    let invalid = json!({
        "title": null, "subtitle": "恩".repeat(201), "year": 10_000, "background": long, "interpretation": long,
    });
    let (status, problem, _) = checker
        .write(Works::Count(1), update, &headers, &invalid.to_string())
        .await;
    let errors = ["/title", "/subtitle", "/year", "/background", "/interpretation"]
        .map(|pointer| json!({ "pointer": pointer, "code": "invalid" }));
    assert_eq!((status, &problem["errors"]), (422, &json!(errors)));
    let (status, ..) = checker
        .write(Works::Count(1), update, &headers, r#"{"year":"1779"}"#)
        .await;
    assert_eq!(status, 422);

    checker.members.viewer.store(true, Ordering::Relaxed);
    let (status, ..) = checker
        .write(Works::Count(1), update, &headers, r#"{"year":1779}"#)
        .await;
    assert_eq!(status, 403);
    let me = "/api/v1/me";
    assert_eq!(
        checker.get(Works::Count(0), me, me).await,
        (
            200,
            json!({ "id": Uuid::from_u128(1), "role": "viewer", "mfa_required": true })
        )
    );
    checker.members.viewer.store(false, Ordering::Relaxed);
    assert_eq!(
        checker.get(Works::Count(0), me, me).await,
        (
            200,
            json!({ "id": Uuid::from_u128(1), "role": "administrator", "mfa_required": true })
        )
    );
}

const UPLOAD: &str = "/api/v1/versions/{id}/score-files/{score_type}";
const DOWNLOAD: &str = "/api/v1/score-files/{id}/content";

impl Checker {
    /// Sends `PUT path` of `uploadScoreFile` with `headers` and `body`.
    async fn upload(&mut self, path: &str, headers: &[(&str, &str)], body: &[u8]) -> (u16, Value) {
        let body = std::str::from_utf8(body).unwrap();
        let (status, body, _) = self.write(Works::Count(0), ("PUT", UPLOAD, path), headers, body).await;
        (status, body)
    }

    /// Sends `GET path` of `downloadScoreFile` with `headers`.
    async fn download(&mut self, path: &str, headers: &[(&str, &str)]) -> (u16, Value, HeaderMap) {
        self.write(Works::Count(0), ("GET", DOWNLOAD, path), headers, "").await
    }
}

/// Calls `listVersions` with each status it returns.
async fn lists_versions(checker: &mut Checker) {
    let versions = "/api/v1/music-works/{id}/versions";
    let work = |n| format!("/api/v1/music-works/{}/versions", Uuid::from_u128(n));
    let (status, listed) = checker.get(Works::Count(0), versions, &work(1)).await;
    assert_eq!((status, &listed["items"][0]["score_files"]), (200, &json!([])));
    assert_eq!(checker.get(Works::Count(0), versions, &work(2)).await.0, 404);
}

/// Calls `recordRecentVersion` and `listRecentVersions` with each status they return.
async fn lists_the_versions_that_the_member_opened(checker: &mut Checker) {
    let works = || Works::Count(1);
    let list = "/api/v1/recent-versions";
    let one = "/api/v1/recent-versions/{id}";
    for version in [common::VERSION, common::ONLY_VERSION, common::VERSION] {
        let path = format!("{list}/{}", version.as_uuid());
        assert_eq!(checker.write(works(), ("PUT", one, &path), &[], "").await.0, 204);
    }
    for missing in [Uuid::from_u128(8).to_string(), "x".to_owned()] {
        let path = format!("{list}/{missing}");
        assert_eq!(checker.write(works(), ("PUT", one, &path), &[], "").await.0, 404);
    }

    let (status, listed) = checker.get(works(), list, list).await;
    assert_eq!((status, listed["items"].as_array().map(Vec::len)), (200, Some(2)));
    assert_eq!(listed["items"][0]["id"], json!(common::VERSION.as_uuid()));
    assert_eq!(listed["items"][0]["music_work"]["title"], "Work 1");
}

/// Calls `getVersion` and `updateVersion` with each status they return.
async fn reads_and_changes_a_version(checker: &mut Checker) {
    let one = "/api/v1/versions/{id}";
    let path = format!("/api/v1/versions/{}", common::VERSION.as_uuid());
    let update = ("PATCH", one, path.as_str());
    let headers = |revision| [("content-type", "application/merge-patch+json"), ("if-match", revision)];
    let (status, read) = checker.get(Works::Count(1), one, &path).await;
    assert_eq!(
        (status, &read["kind"], &read["bpm"], &read["music_work"]["title"]),
        (200, &json!("translation"), &Value::Null, &json!("Work 1"))
    );
    for missing in [Uuid::from_u128(8).to_string(), "x".to_owned()] {
        let path = format!("/api/v1/versions/{missing}");
        assert_eq!(checker.get(Works::Count(1), one, &path).await.0, 404);
        let update = ("PATCH", one, path.as_str());
        assert_eq!(
            checker.write(Works::Count(1), update, &headers("\"1\""), "{}").await.0,
            404
        );
    }

    let details = json!({
        "catalog_number": 9, "kind": "arrangement", "language": "zh-Hant", "key": "Bb", "time_signature": "6/8",
        "bpm": 72, "copyright": "Cafe\u{301}",
        "lyrics": [
            { "kind": "verse", "label": "V1", "text": "清晨的光\n照進小窗" },
            { "kind": "chorus", "label": "C", "text": "再唱一次" },
        ],
    });
    let (status, updated, answered) = checker
        .write(Works::Count(1), update, &headers("\"1\""), &details.to_string())
        .await;
    assert_eq!((status, &updated["revision"]), (200, &json!(2)));
    assert_eq!(answered[header::ETAG], "\"2\"");
    assert_eq!(updated["copyright"], json!("Caf\u{e9}"));
    for field in [
        "catalog_number",
        "kind",
        "language",
        "key",
        "time_signature",
        "bpm",
        "lyrics",
    ] {
        assert_eq!(updated[field], details[field], "{field}");
    }
    let (status, cleared, _) = checker
        .write(
            Works::Count(1),
            update,
            &headers("\"2\""),
            r#"{"bpm":null,"lyrics":[]}"#,
        )
        .await;
    assert_eq!(
        (status, &cleared["bpm"], &cleared["key"], &cleared["lyrics"]),
        (200, &Value::Null, &json!("Bb"), &json!([]))
    );

    let taken = json!({ "catalog_number": common::TAKEN_NUMBER }).to_string();
    let (status, problem, _) = checker.write(Works::Count(1), update, &headers("\"3\""), &taken).await;
    assert_eq!(
        (status, &problem["errors"]),
        (422, &json!([{ "pointer": "/catalog_number", "code": "taken" }]))
    );
    refuses_an_invalid_change_of_a_version(checker, update).await;
}

fn section(label: &str, text: &str) -> Value {
    json!({ "kind": "verse", "label": label, "text": text })
}

/// Calls `updateVersion` with invalid fields, without the current revision, and as a viewer.
async fn refuses_an_invalid_change_of_a_version(checker: &mut Checker, update: (&str, &str, &str)) {
    let merge_patch = ("content-type", "application/merge-patch+json");
    let invalid = [
        json!({
            "catalog_number": 0, "kind": "x", "language": "?", "key": "H", "time_signature": "4/5", "bpm": 401,
            "copyright": "恩".repeat(10_001), "lyrics": vec![section("V1", "恩"); 51],
        }),
        json!({ "catalog_number": null, "kind": null, "lyrics": null }),
    ];
    for body in invalid {
        let (status, problem, _) = checker
            .write(
                Works::Count(1),
                update,
                &[merge_patch, ("if-match", "\"3\"")],
                &body.to_string(),
            )
            .await;
        let named: BTreeSet<_> = problem["errors"]
            .as_array()
            .unwrap()
            .iter()
            .map(|error| error["pointer"].as_str().unwrap()[1..].to_owned())
            .collect();
        let sent: BTreeSet<_> = body.as_object().unwrap().keys().cloned().collect();
        assert_eq!((status, named), (422, sent));
    }
    let sections = json!({ "lyrics": [section("V1", "恩"), { "kind": "x", "label": "", "text": " " }] }).to_string();
    let headers = [merge_patch, ("if-match", "\"3\"")];
    let (status, problem, _) = checker.write(Works::Count(1), update, &headers, &sections).await;
    let invalid =
        ["kind", "label", "text"].map(|name| json!({ "pointer": format!("/lyrics/1/{name}"), "code": "invalid" }));
    assert_eq!((status, &problem["errors"]), (422, &json!(invalid)));
    for (if_match, expected) in [(None, 428), (Some("\"1\""), 412)] {
        let headers: Vec<_> = [Some(merge_patch), if_match.map(|value| ("if-match", value))]
            .into_iter()
            .flatten()
            .collect();
        let (status, ..) = checker.write(Works::Count(1), update, &headers, r#"{"bpm":80}"#).await;
        assert_eq!(status, expected, "{if_match:?}");
    }
    checker.members.viewer.store(true, Ordering::Relaxed);
    let (status, ..) = checker
        .write(
            Works::Count(1),
            update,
            &[merge_patch, ("if-match", "\"3\"")],
            r#"{"bpm":80}"#,
        )
        .await;
    assert_eq!(status, 403);
    checker.members.viewer.store(false, Ordering::Relaxed);
}

/// Calls `uploadScoreFile` with each status that only it returns, and resolves to the path of the uploaded file's
/// content.
async fn uploads_a_score_file(checker: &mut Checker) -> String {
    let staff = format!("/api/v1/versions/{}/score-files/staff", common::VERSION.as_uuid());
    let (status, uploaded) = checker.upload(&staff, &[], common::PDF).await;
    assert_eq!(
        (status, &uploaded["score_type"], &uploaded["format"]),
        (200, &json!("staff"), &json!("pdf"))
    );
    let (status, refused) = checker.upload(&staff, &[], b"plain text").await;
    assert_eq!(
        (status, &refused["errors"][0]["code"]),
        (422, &json!("unsupported_format"))
    );
    uploads_the_other_formats(checker, &staff).await;
    let unknown_type = staff.replace("staff", "tab");
    assert_eq!(checker.upload(&unknown_type, &[], common::PDF).await.0, 422);
    let other_version = format!("/api/v1/versions/{}/score-files/staff", Uuid::from_u128(8));
    assert_eq!(checker.upload(&other_version, &[], common::PDF).await.0, 404);
    let over = [("content-length", "52428801")];
    assert_eq!(checker.upload(&staff, &over, b"").await.0, 413);

    checker.members.viewer.store(true, Ordering::Relaxed);
    assert_eq!(checker.upload(&staff, &[], common::PDF).await.0, 403);
    checker.members.viewer.store(false, Ordering::Relaxed);
    checker.scores.store_down.store(true, Ordering::Relaxed);
    assert_eq!(checker.upload(&staff, &[], common::PDF).await.0, 503);
    checker.scores.store_down.store(false, Ordering::Relaxed);
    format!("/api/v1/score-files/{}/content", uploaded["id"].as_str().unwrap())
}

/// A ZIP file with only the list of entries by which the server knows compressed `MusicXML`. It is text, as `upload`
/// sends text.
fn mxl() -> String {
    let nul = |count| "\0".repeat(count);
    let length = |text: &str| char::from(u8::try_from(text.len()).unwrap());
    let entry = |name: &str| format!("PK\x01\x02{}{}{}{name}", nul(24), length(name), nul(17));
    let entries = entry("META-INF/container.xml") + &entry("score.xml");
    let size = length(&entries);
    format!("PK\x03\x04{entries}PK\x05\x06{}{size}{}", nul(8), nul(9))
}

/// Uploads a file of each format but PDF beside the PDF, and downloads it as an attachment with its media type.
async fn uploads_the_other_formats(checker: &mut Checker, staff: &str) {
    let mxl = mxl();
    let files: [(&str, &str, &[u8]); 3] = [
        (
            "musicxml",
            "application/vnd.recordare.musicxml+xml",
            b"<score-partwise/>",
        ),
        ("mxl", "application/vnd.recordare.musicxml", mxl.as_bytes()),
        ("midi", "audio/midi", b"MThd\0\0\0\x06"),
    ];
    for (format, media_type, content) in files {
        let (status, uploaded) = checker.upload(staff, &[], content).await;
        assert_eq!((status, &uploaded["format"]), (200, &json!(format)));
        let path = format!("/api/v1/score-files/{}/content", uploaded["id"].as_str().unwrap());
        for (range, expected) in [(None, 200), (Some(("range", "bytes=0-3")), 206)] {
            let (status, _, headers) = checker.download(&path, range.as_slice()).await;
            assert_eq!(status, expected);
            assert_eq!(headers[header::CONTENT_TYPE], media_type);
            assert_eq!(headers[header::CONTENT_DISPOSITION], "attachment");
        }
    }
}

/// Calls `downloadScoreFile` with each status that only it returns.
async fn downloads_a_score_file(checker: &mut Checker, content: &str) {
    let (status, whole, headers) = checker.download(content, &[]).await;
    assert_eq!((status, whole.as_str().unwrap().as_bytes()), (200, common::PDF));
    assert_eq!(headers[header::CACHE_CONTROL], "private, no-cache");
    let etag = headers[header::ETAG].to_str().unwrap().to_owned();
    let size = common::PDF.len();

    let (status, part, headers) = checker.download(content, &[("range", "bytes=0-4")]).await;
    assert_eq!((status, part), (206, json!("%PDF-")));
    assert_eq!(headers[header::CONTENT_RANGE], format!("bytes 0-4/{size}").as_str());
    assert_eq!(checker.download(content, &[("if-none-match", &etag)]).await.0, 304);
    let (status, _, headers) = checker.download(content, &[("range", &format!("bytes={size}-"))]).await;
    assert_eq!(status, 416);
    assert_eq!(headers[header::CONTENT_RANGE], format!("bytes */{size}").as_str());
    let missing = format!("/api/v1/score-files/{}/content", Uuid::from_u128(9));
    assert_eq!(checker.download(&missing, &[]).await.0, 404);

    checker.scores.store_down.store(true, Ordering::Relaxed);
    assert_eq!(checker.download(content, &[]).await.0, 503);
    checker.scores.store_down.store(false, Ordering::Relaxed);
}

/// Calls each operation on the themes, the scripture references and the related works of a music work.
async fn links_a_music_work(checker: &mut Checker) {
    let works = || Works::Count(0);
    let json_body = [("content-type", "application/json")];
    let id = |n: u128| Uuid::from_u128(n).to_string();
    let themes = "/api/v1/themes";
    assert_eq!(
        checker.get(works(), themes, themes).await.1["items"][0]["name"],
        "Grace"
    );

    let verses = json!({ "book": "EPH", "start_chapter": 2, "start_verse": 8, "end_verse": 9 });
    let whole =
        json!({ "id": id(1), "book": "EPH", "start_chapter": 2, "start_verse": 8, "end_chapter": 2, "end_verse": 9 });
    let reference = |field: &str, value: Value| {
        let mut body = verses.clone();
        body[field] = value;
        body
    };
    for (part, item, new, added, refused) in [
        (
            "themes",
            "theme_id",
            json!({ "name": "Cafe\u{301}" }),
            json!({ "id": id(1), "name": "Caf\u{e9}" }),
            vec![(json!({ "name": " " }), "/name")],
        ),
        (
            "scripture-references",
            "reference_id",
            verses.clone(),
            whole,
            vec![
                (reference("book", json!("Ephesians")), "/book"),
                (reference("start_chapter", json!(7)), "/start_chapter"),
                (reference("start_verse", Value::Null), "/start_verse"),
                (reference("end_chapter", json!(1)), "/end_chapter"),
                (reference("end_verse", json!(7)), "/end_verse"),
            ],
        ),
        (
            "related-works",
            "related_id",
            json!({ "music_work_id": id(2) }),
            json!({ "id": id(2), "title": "Work 2", "subtitle": null }),
            [id(1), id(3), "x".to_owned()]
                .map(|other| (json!({ "music_work_id": other }), "/music_work_id"))
                .to_vec(),
        ),
    ] {
        let list = format!("/api/v1/music-works/{{id}}/{part}");
        let path = |work: &str| format!("/api/v1/music-works/{work}/{part}");
        let (status, listed) = checker.get(works(), &list, &path(&id(1))).await;
        assert_eq!((status, listed["items"].as_array().unwrap().len()), (200, 1), "{part}");
        let (one, body) = (path(&id(1)), new.to_string());
        let post = ("POST", list.as_str(), one.as_str());
        let (status, answered, _) = checker.write(works(), post, &json_body, &body).await;
        assert_eq!((status, answered), (201, added), "{part}");
        for missing in [path(&id(9)), path("x")] {
            assert_eq!(checker.get(works(), &list, &missing).await.0, 404, "{part}");
            let (status, ..) = checker
                .write(works(), ("POST", list.as_str(), missing.as_str()), &json_body, &body)
                .await;
            assert_eq!(status, 404, "{part}");
        }
        for (body, pointer) in refused {
            let (status, problem, _) = checker.write(works(), post, &json_body, &body.to_string()).await;
            assert_eq!(status, 422, "{body}");
            assert_eq!(
                problem["errors"],
                json!([{ "pointer": pointer, "code": "invalid" }]),
                "{body}"
            );
        }

        let template = format!("{list}/{{{item}}}");
        let [known, malformed] = [id(2), "x".to_owned()].map(|item| format!("{one}/{item}"));
        for (path, expected) in [(&known, 204), (&malformed, 404)] {
            let delete = ("DELETE", template.as_str(), path.as_str());
            assert_eq!(checker.write(works(), delete, &[], "").await.0, expected, "{path}");
        }
        checker.members.viewer.store(true, Ordering::Relaxed);
        let delete = ("DELETE", template.as_str(), known.as_str());
        assert_eq!(checker.write(works(), delete, &[], "").await.0, 403, "{part}");
        let (status, ..) = checker.write(works(), post, &json_body, &body).await;
        assert_eq!(status, 403, "{part}");
        checker.members.viewer.store(false, Ordering::Relaxed);
    }
}

async fn lists_the_works_with_a_theme(checker: &mut Checker) {
    let list = "/api/v1/music-works";
    for (name, count) in [("Grace", 1), ("Faith", 0)] {
        let (status, page) = checker
            .get(Works::Count(3), list, &format!("{list}?theme={name}"))
            .await;
        assert_eq!(
            (status, page["items"].as_array().unwrap().len()),
            (200, count),
            "{name}"
        );
    }
    for (query, code) in [("theme=", "invalid"), ("theme=a&theme=b", "duplicate")] {
        let (status, refused) = checker.get(Works::Count(3), list, &format!("{list}?{query}")).await;
        assert_eq!(status, 422, "{query}");
        assert_eq!(
            refused["errors"],
            json!([{ "pointer": "/theme", "code": code }]),
            "{query}"
        );
    }
}

/// Calls `search` with each status it returns.
async fn searches(checker: &mut Checker) {
    let search = "/api/v1/search";
    let (status, first) = checker.get(Works::Count(0), search, "/api/v1/search?q=7").await;
    assert_eq!((status, first["items"].as_array().unwrap().len()), (200, 50));
    assert_eq!(first["items"][0]["versions"][0]["catalog_number"], 7);
    assert_eq!(first["people"][0]["name"], "John Newton");
    let cursor = first["next_cursor"].as_str().unwrap();
    let next = format!("/api/v1/search?q=7&cursor={cursor}");
    let (status, last) = checker.get(Works::Count(0), search, &next).await;
    assert_eq!((status, last["items"].as_array().unwrap().len()), (200, 1));
    assert_eq!((&last["next_cursor"], &last["people"]), (&Value::Null, &json!([])));
    assert_eq!(
        (first["themes"][0]["name"].as_str(), &last["themes"]),
        (Some("Grace"), &json!([]))
    );

    for (query, code) in [
        ("", "invalid"),
        ("?q=%20", "invalid"),
        ("?q=a%00b", "invalid"),
        (&format!("?q={}", "a".repeat(201)), "invalid"),
        ("?q=a&q=b", "duplicate"),
    ] {
        let (status, refused) = checker
            .get(Works::Count(0), search, &format!("/api/v1/search{query}"))
            .await;
        assert_eq!(status, 422, "{query}");
        assert_eq!(refused["errors"], json!([{ "pointer": "/q", "code": code }]), "{query}");
    }
    for cursor in ["x", "1.x", "x.00000000-0000-0000-0000-000000000001"] {
        let path = format!("/api/v1/search?q=a&cursor={cursor}");
        let (status, refused) = checker.get(Works::Count(0), search, &path).await;
        assert_eq!((status, &refused["errors"][0]["pointer"]), (422, &json!("/cursor")));
    }
    for (text, status) in [("%25_%22%5C", 200), ("down", 503), ("broken", 500)] {
        let path = format!("/api/v1/search?q={text}");
        assert_eq!(checker.get(Works::Count(0), search, &path).await.0, status, "{text}");
    }
}

/// Calls `suggest` with each status it returns.
async fn suggests(checker: &mut Checker) {
    let suggestions = "/api/v1/search/suggestions";
    let path = |query: &str| format!("{suggestions}{query}");
    let (status, found) = checker.get(Works::Count(0), suggestions, &path("?q=7")).await;
    let works = found["music_works"].as_array().unwrap();
    assert_eq!((status, works.len()), (200, 3));
    assert_eq!(
        (&works[0]["catalog_number"], &works[1]["catalog_number"]),
        (&json!(7), &Value::Null)
    );
    assert_eq!(found["people"][0]["name"], "John Newton");
    assert_eq!(found["themes"][0]["name"], "Grace");
    assert_eq!(found["lyrics"][0]["lyrics_excerpt"], "…清晨的光");

    for (query, pointer, code) in [
        ("", "/q", "invalid"),
        ("?q=%20", "/q", "invalid"),
        ("?q=a%00b", "/q", "invalid"),
        (&format!("?q={}", "a".repeat(201)), "/q", "invalid"),
        ("?q=a&q=b", "/q", "duplicate"),
        ("?q=a&limit=3", "/limit", "unknown"),
    ] {
        let (status, refused) = checker.get(Works::Count(0), suggestions, &path(query)).await;
        assert_eq!(status, 422, "{query}");
        assert_eq!(
            refused["errors"],
            json!([{ "pointer": pointer, "code": code }]),
            "{query}"
        );
    }
    for (text, status) in [("%25_%22%5C", 200), ("down", 503), ("broken", 500)] {
        let path = path(&format!("?q={text}"));
        assert_eq!(
            checker.get(Works::Count(0), suggestions, &path).await.0,
            status,
            "{text}"
        );
    }
}

/// Calls `search` with filters, and `getSearchFilters`.
async fn filters_a_search(checker: &mut Checker) {
    let search = "/api/v1/search";
    let every = "key=E%E2%99%AD&key=F%23m&time_signature=6/8&language=ZH-hant&score_type=chord&score_type=lead\
                 &min_bpm=60&max_bpm=90&theme=%20Cafe%CC%81";
    let (status, found) = checker.get(Works::Count(0), search, &format!("{search}?{every}")).await;
    assert_eq!((status, found["items"].as_array().unwrap().len()), (200, 1));
    assert_eq!((&found["themes"], &found["people"]), (&json!([]), &json!([])));

    let (status, people) = checker
        .get(Works::Count(0), search, &format!("{search}?q=7&type=person"))
        .await;
    assert_eq!(
        (status, &people["items"], &people["themes"]),
        (200, &json!([]), &json!([]))
    );
    assert_eq!(people["people"][0]["name"], "John Newton");

    for (query, pointer, code) in [
        ("type=work", "/q", "invalid"),
        ("q=a&type=version", "/type", "invalid"),
        ("q=a&type=work&type=work", "/type", "duplicate"),
        ("key=H", "/key", "invalid"),
        ("key=D&key=", "/key", "invalid"),
        ("time_signature=4/5", "/time_signature", "invalid"),
        ("language=english", "/language", "invalid"),
        ("score_type=tab", "/score_type", "invalid"),
        ("theme=", "/theme", "invalid"),
        ("min_bpm=-60", "/min_bpm", "invalid"),
        ("min_bpm=fast", "/min_bpm", "invalid"),
        ("max_bpm=401", "/max_bpm", "invalid"),
        ("min_bpm=60&min_bpm=70", "/min_bpm", "duplicate"),
        ("min_bpm=90&max_bpm=60", "/max_bpm", "invalid"),
        ("key=D&meter=4/4", "/meter", "unknown"),
    ] {
        let path = format!("{search}?{query}");
        let (status, refused) = checker.get(Works::Count(0), search, &path).await;
        let expected = json!([{ "pointer": pointer, "code": code }]);
        assert_eq!((status, &refused["errors"]), (422, &expected), "{query}");
    }

    let filters = "/api/v1/search/filters";
    let (status, options) = checker.get(Works::Count(0), filters, filters).await;
    let expected = json!({
        "keys": ["Eb", "F#m"],
        "bpm": { "min": 60, "max": 90 },
        "time_signatures": ["6/8"],
        "languages": ["zh-Hant"],
        "themes": ["Caf\u{e9}"],
        "score_types": ["chord", "lead"],
    });
    assert_eq!((status, options), (200, expected));
}

const PEOPLE: &str = "/api/v1/people";

/// Calls `listPeople` and `createPerson` with each status they return.
async fn finds_and_creates_people(checker: &mut Checker) {
    let (status, listed) = checker.get(Works::Count(0), PEOPLE, "/api/v1/people?q=%20new").await;
    assert_eq!((status, &listed["items"][0]["name"]), (200, &json!("John Newton")));
    for (query, pointer, code) in [
        ("", "/q", "invalid"),
        ("?q=%20", "/q", "invalid"),
        ("?q=a&q=b", "/q", "duplicate"),
        ("?q=a&a~%2Fb=1", "/a~0~1b", "unknown"),
    ] {
        let (status, refused) = checker.get(Works::Count(0), PEOPLE, &format!("{PEOPLE}{query}")).await;
        let expected = json!([{ "pointer": pointer, "code": code }]);
        assert_eq!((status, &refused["errors"]), (422, &expected), "{query}");
    }
    for (text, status) in [("down", 503), ("broken", 500)] {
        let path = format!("{PEOPLE}?q={text}");
        assert_eq!(checker.get(Works::Count(0), PEOPLE, &path).await.0, status, "{text}");
    }

    let (status, created, headers) = checker.post(PEOPLE, &json!({ "name": " Cafe\u{301} " })).await;
    assert_eq!((status, &created["name"]), (201, &json!("Caf\u{e9}")));
    assert_eq!(headers[header::ETAG], "\"1\"");
    let location = format!("{PEOPLE}/{}", common::PERSON.as_uuid());
    assert_eq!(headers[header::LOCATION], location.as_str());
    for (body, status) in [
        (json!({ "name": " " }), 422),
        (json!({ "name": "a", "role": "lyricist" }), 422),
        (json!({ "name": "down" }), 503),
        (json!({ "name": "broken" }), 500),
    ] {
        assert_eq!(checker.post(PEOPLE, &body).await.0, status, "{body}");
    }
    checker.members.viewer.store(true, Ordering::Relaxed);
    assert_eq!(checker.post(PEOPLE, &json!({ "name": "a" })).await.0, 403);
    checker.members.viewer.store(false, Ordering::Relaxed);
}

/// Calls `getPerson` and `updatePerson` with each status they return.
async fn reads_and_renames_a_person(checker: &mut Checker) {
    let one = "/api/v1/people/{id}";
    let path = format!("{PEOPLE}/{}", common::PERSON.as_uuid());
    let (status, read) = checker.get(Works::Count(0), one, &path).await;
    assert_eq!((status, &read["revision"]), (200, &json!(1)));
    let current = [("content-type", "application/merge-patch+json"), ("if-match", "\"1\"")];
    let update = ("PATCH", one, path.as_str());
    for missing in [Uuid::from_u128(8).to_string(), "x".to_owned()] {
        let path = format!("{PEOPLE}/{missing}");
        assert_eq!(checker.get(Works::Count(0), one, &path).await.0, 404);
        let update = ("PATCH", one, path.as_str());
        assert_eq!(checker.write(Works::Count(0), update, &current, "{}").await.0, 404);
    }
    let (status, renamed, headers) = checker
        .write(Works::Count(0), update, &current, r#"{"name":"J. Newton"}"#)
        .await;
    assert_eq!((status, &renamed["name"]), (200, &json!("J. Newton")));
    assert_eq!(headers[header::ETAG], "\"2\"");
    let (status, kept, _) = checker.write(Works::Count(0), update, &current, "{}").await;
    assert_eq!((status, &kept["name"]), (200, &json!("John Newton")));
    for (body, expected) in [
        (r#"{"name":null}"#, 422),
        (r#"{"name":""}"#, 422),
        ("x", 400),
        (r#"{"name":"down"}"#, 503),
        (r#"{"name":"broken"}"#, 500),
    ] {
        let (status, ..) = checker.write(Works::Count(0), update, &current, body).await;
        assert_eq!(status, expected, "{body}");
    }
    let stale = [current[0], ("if-match", "\"2\"")];
    for (headers, expected) in [(&current[..1], 428), (&stale[..], 412)] {
        assert_eq!(checker.write(Works::Count(0), update, headers, "{}").await.0, expected);
    }
    checker.members.viewer.store(true, Ordering::Relaxed);
    assert_eq!(checker.write(Works::Count(0), update, &current, "{}").await.0, 403);
    checker.members.viewer.store(false, Ordering::Relaxed);
}

/// Calls `listPersonCredits` with each status it returns.
async fn lists_the_credits_of_a_person(checker: &mut Checker) {
    let credits = "/api/v1/people/{id}/credits";
    let path = format!("{PEOPLE}/{}/credits", common::PERSON.as_uuid());
    let (status, first) = checker.get(Works::Count(0), credits, &path).await;
    assert_eq!((status, first["items"].as_array().unwrap().len()), (200, 50));
    assert_eq!(first["items"][0]["version"], Value::Null);
    let next = format!("{path}?cursor={}", first["next_cursor"].as_str().unwrap());
    let (status, last) = checker.get(Works::Count(0), credits, &next).await;
    assert_eq!((status, last["items"].as_array().unwrap().len()), (200, 2));
    assert_eq!(last["next_cursor"], Value::Null);
    let of_version = &last["items"][1];
    assert_eq!(
        (&of_version["role"], &of_version["version"]["catalog_number"]),
        (&json!("arranger"), &json!(1))
    );
    for cursor in ["x", "singer.00000000-0000-0000-0000-000000000001", "lyricist.x"] {
        let path = format!("{path}?cursor={cursor}");
        let (status, refused) = checker.get(Works::Count(0), credits, &path).await;
        assert_eq!((status, &refused["errors"][0]["pointer"]), (422, &json!("/cursor")));
    }
    let missing = format!("{PEOPLE}/{}/credits", Uuid::from_u128(8));
    assert_eq!(checker.get(Works::Count(0), credits, &missing).await.0, 404);
}

/// Calls the operations of the credits of a music work and of a version with each status they return.
async fn credits_a_person(checker: &mut Checker) {
    let version = common::VERSION.as_uuid();
    for (kind, id, role, other_role) in [
        ("music-works", Uuid::from_u128(1), "lyricist", "arranger"),
        ("versions", version, "arranger", "lyricist"),
    ] {
        let list = format!("/api/v1/{kind}/{{id}}/credits");
        let one = format!("{list}/{{role}}/{{person_id}}");
        let (status, credits) = checker
            .get(Works::Count(0), &list, &format!("/api/v1/{kind}/{id}/credits"))
            .await;
        assert_eq!((status, &credits["items"][0]["role"]), (200, &json!(role)));
        let missing = Uuid::from_u128(8);
        for id in [missing.to_string(), "x".to_owned()] {
            let path = format!("/api/v1/{kind}/{id}/credits");
            assert_eq!(checker.get(Works::Count(0), &list, &path).await.0, 404);
        }
        let person = common::PERSON.as_uuid();
        let path = |id, role, person| format!("/api/v1/{kind}/{id}/credits/{role}/{person}");
        for (method, path, expected) in [
            ("PUT", path(id, role, person), 204),
            ("PUT", path(id, role, missing), 404),
            ("PUT", path(missing, role, person), 404),
            ("PUT", path(id, other_role, person), 422),
            ("DELETE", path(id, role, person), 204),
            ("DELETE", path(id, role, missing), 204),
            ("DELETE", path(id, "singer", person), 422),
            ("DELETE", format!("/api/v1/{kind}/{id}/credits/{role}/x"), 404),
        ] {
            let (status, ..) = checker.write(Works::Count(0), (method, &one, &path), &[], "").await;
            assert_eq!(status, expected, "{method} {path}");
        }
        checker.members.viewer.store(true, Ordering::Relaxed);
        for method in ["PUT", "DELETE"] {
            let path = path(id, role, person);
            let (status, ..) = checker.write(Works::Count(0), (method, &one, &path), &[], "").await;
            assert_eq!(status, 403, "{method}");
        }
        checker.members.viewer.store(false, Ordering::Relaxed);
    }
}

async fn manages_people(checker: &mut Checker) {
    finds_and_creates_people(checker).await;
    reads_and_renames_a_person(checker).await;
    lists_the_credits_of_a_person(checker).await;
    credits_a_person(checker).await;
}

/// Calls `listMusicWorks` with each status that a signed-in member gets.
async fn lists_music_works(checker: &mut Checker) {
    let list = "/api/v1/music-works";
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
}

/// The operations of a session that a member who must set up MFA can still call.
const MFA_SETUP: [&str; 16] = [
    "signOut",
    "getTotpStatus",
    "enrolTotp",
    "activateTotp",
    "deactivateTotp",
    "regenerateRecoveryCodes",
    "listPasskeys",
    "startPasskeyRegistration",
    "finishPasskeyRegistration",
    "removePasskey",
    "getReauthenticationMethods",
    "checkRecentAuthentication",
    "reauthenticateWithPassword",
    "startPasskeyReauthentication",
    "finishPasskeyReauthentication",
    "reauthenticateApp",
];

/// The operations that a member can do only within 15 minutes after they verified their identity.
const SENSITIVE: [&str; 10] = [
    "checkRecentAuthentication",
    "enrolTotp",
    "activateTotp",
    "deactivateTotp",
    "regenerateRecoveryCodes",
    "startPasskeyRegistration",
    "finishPasskeyRegistration",
    "removePasskey",
    "resetMemberMfa",
    "createInvitationLink",
];

async fn signed_in() -> Checker {
    let members = Arc::default();
    let identity = common::identity(&members);
    let cookie = common::session_cookie(&identity).await;
    Checker {
        contract: contract(),
        called: BTreeSet::new(),
        identity,
        totp: common::totp(&members),
        google: Some(common::google(&members)),
        sign_in_links: Some(common::sign_in_links(&members)),
        passkeys: Some(common::passkeys(&members)),
        members,
        scores: Arc::default(),
        recent_versions: Arc::default(),
        cookie,
    }
}

/// Calls each operation that needs a session as a newly signed-in member. The operations whose problem has the type
/// `refusal` must be the ones that `is_refused` names.
async fn refuses(checker: &mut Checker, refusal: &str, is_refused: impl Fn(&str) -> bool) {
    let paths = checker.contract["paths"].as_object().unwrap().clone();
    let body = json!({ "code_challenge": common::challenge_of(&"v".repeat(43)) }).to_string();
    for (template, method) in paths.keys().flat_map(|path| METHODS.map(|method| (path, method))) {
        let operation = &paths[template][method];
        if operation.is_null() || operation["security"] == json!([]) {
            continue;
        }
        let operation = operation["operationId"].as_str().unwrap();
        let path = template
            .split('/')
            .map(|segment| if segment.starts_with('{') { "7" } else { segment })
            .collect::<Vec<_>>()
            .join("/");
        let headers = [("content-type", "application/json")];
        let call = (method.to_uppercase(), template.as_str(), path.as_str());
        let request = (call.0.as_str(), call.1, call.2);
        // `signOut` ends the session.
        checker.cookie = common::session_cookie(&checker.identity).await;
        let (status, problem, _) = checker.write(Works::Count(1), request, &headers, &body).await;
        assert_eq!(
            (status, &problem["type"]) == (403, &json!(refusal)),
            is_refused(operation),
            "{operation} {status} {problem}"
        );
    }
}

#[tokio::test]
async fn a_member_who_must_set_up_mfa_can_do_nothing_else() {
    let mut checker = signed_in().await;
    checker.members.needs_mfa.store(true, Ordering::Relaxed);
    refuses(&mut checker, "/problems/mfa-required", |operation| {
        !MFA_SETUP.contains(&operation)
    })
    .await;
}

#[tokio::test]
async fn a_member_who_verified_their_identity_too_long_ago_can_do_no_sensitive_operation() {
    let mut checker = signed_in().await;
    checker.members.needs_reauthentication.store(true, Ordering::Relaxed);
    refuses(&mut checker, "/problems/reauthentication-required", |operation| {
        SENSITIVE.contains(&operation)
    })
    .await;
}

#[tokio::test]
async fn each_way_to_sign_in_but_the_passkey_names_the_passkey_that_it_needs() {
    let mut checker = signed_in().await;
    let cookie = std::mem::take(&mut checker.cookie);
    *checker.members.down.lock().unwrap() = Some(|| AppError::PasskeyRequired);

    let sign_in = json!({ "email": common::EMAIL, "password": common::PASSWORD });
    let (status, problem, headers) = checker.post("/api/v1/session", &sign_in).await;
    assert_eq!((status, &problem["type"]), (403, &json!("/problems/passkey-required")));
    assert!(!headers.contains_key(header::SET_COOKIE));

    let token = cookie.split_once('=').unwrap().1;
    checker.cookie = format!("__Host-selah_sign_in_attempt={token}");
    let link = json!({ "token": token });
    let (status, problem, _) = checker.post("/api/v1/sign-in-links/session", &link).await;
    assert_eq!((status, &problem["type"]), (403, &json!("/problems/passkey-required")));

    let callback = "/api/v1/sign-in/google/callback";
    checker.cookie = format!("__Host-selah_sign_in={token}");
    let finish = format!("{callback}?code=x&state=y");
    let request = Request::get(finish).header(header::COOKIE, &checker.cookie);
    let request = request.body(Body::empty()).unwrap();
    let (status, _, headers) = checker.call(Works::Count(0), callback, request).await;
    assert_eq!(
        (status, &headers[header::LOCATION]),
        (
            303,
            &header::HeaderValue::from_static("/sign-in-failed#passkey-required")
        )
    );
}

#[tokio::test]
async fn the_last_mfa_is_a_conflict_that_names_itself() {
    let mut checker = signed_in().await;
    checker.post(ENROL_PATH, &Value::Null).await;
    checker.post(ACTIVATE_PATH, &code("000001")).await;
    checker.members.keeps_mfa.store(true, Ordering::Relaxed);
    let (status, problem, _) = checker.post(DEACTIVATE_PATH, &code("000002")).await;
    assert_eq!((status, &problem["type"]), (409, &json!("/problems/last-mfa")));
    let path = format!("{PASSKEYS}/{}", Uuid::from_u128(7));
    let (status, problem, _) = checker
        .write(Works::Count(0), ("DELETE", PASSKEY, &path), &[], "")
        .await;
    assert_eq!((status, &problem["type"]), (409, &json!("/problems/last-mfa")));
}

#[tokio::test]
async fn every_operation_conforms_to_the_contract() {
    let members = Arc::default();
    let identity = common::identity(&members);
    let link = common::setup_link(&identity).await;
    let google = common::google(&members);
    let google_with_totp = google.clone();
    let mut checker = Checker {
        contract: contract(),
        called: BTreeSet::new(),
        identity,
        totp: common::totp(&members),
        google: None,
        sign_in_links: Some(common::sign_in_links(&members)),
        passkeys: None,
        members,
        scores: Arc::default(),
        recent_versions: Arc::default(),
        cookie: String::new(),
    };
    signs_in_with_google(&mut checker, google).await;
    let list = "/api/v1/music-works";
    let session = "/api/v1/session";

    let (status, unauthenticated) = checker.get(Works::Count(1), list, list).await;
    assert_eq!(
        (status, &unauthenticated["type"]),
        (401, &json!("/problems/unauthenticated"))
    );

    let (status, ..) = checker
        .post("/api/v1/app-authorizations", &json!({ "code_challenge": "x" }))
        .await;
    assert_eq!(status, 401);

    sets_a_password_and_signs_in(&mut checker, &link).await;
    signs_the_app_in(&mut checker).await;
    signs_in_to_the_app_with_a_link(&mut checker).await;
    signs_in_with_a_link(&mut checker).await;
    enables_and_uses_totp(&mut checker, google_with_totp).await;
    uses_passkeys(&mut checker).await;
    reauthenticates(&mut checker).await;
    creates_and_updates_a_music_work(&mut checker).await;
    deletes_a_music_work(&mut checker).await;
    creates_and_deletes_a_version(&mut checker).await;
    invites_a_member(&mut checker).await;
    accepts_an_invitation(&mut checker).await;
    revokes_an_invitation(&mut checker).await;
    hides_invitations_from_a_viewer(&mut checker).await;
    resets_the_mfa_of_a_member(&mut checker).await;
    lists_versions(&mut checker).await;
    reads_and_changes_a_version(&mut checker).await;
    lists_the_versions_that_the_member_opened(&mut checker).await;
    let content = uploads_a_score_file(&mut checker).await;
    downloads_a_score_file(&mut checker, &content).await;
    links_a_music_work(&mut checker).await;
    lists_the_works_with_a_theme(&mut checker).await;
    searches(&mut checker).await;
    suggests(&mut checker).await;
    filters_a_search(&mut checker).await;
    manages_people(&mut checker).await;
    lists_music_works(&mut checker).await;

    checker.members.revoked.store(true, Ordering::Relaxed);
    let (status, revoked) = checker.get(Works::Count(1), list, list).await;
    assert_eq!((status, &revoked["type"]), (401, &json!("/problems/session-revoked")));
    checker.members.revoked.store(false, Ordering::Relaxed);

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
