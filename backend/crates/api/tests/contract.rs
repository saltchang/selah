//! Checks the server against openapi/bundled.json: each response has a documented status, content type and body
//! schema, and the test calls every operation of the contract.
#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]

use std::collections::BTreeSet;
use std::path::PathBuf;
use std::sync::Arc;

use api::{AppState, SecurityHeaders, router};
use application::error::{AppError, PortFuture};
use application::library::MusicWorkRepository;
use axum::Router;
use axum::body::Body;
use axum::http::{Request, header};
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

fn app(works: Works) -> Router {
    let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("contract-web");
    std::fs::create_dir_all(&dir).unwrap();
    let state = AppState {
        probes: Vec::new(),
        music_works: Arc::new(works),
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
}

impl Checker {
    /// Sends `GET path` and checks the response against the operation `template` documents.
    async fn get(&mut self, app: Router, template: &str, path: &str) -> (u16, Value) {
        let operation = &self.contract["paths"][template]["get"];
        assert!(operation.is_object(), "the contract has no GET {template}");
        self.called
            .insert(operation["operationId"].as_str().unwrap().to_owned());

        let response = app
            .oneshot(Request::get(path).body(Body::empty()).unwrap())
            .await
            .unwrap();
        let status = response.status().as_u16();
        let content_type = response.headers()[header::CONTENT_TYPE].to_str().unwrap().to_owned();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();

        let documented = resolve(&self.contract, &operation["responses"][status.to_string()]);
        assert!(
            documented.is_object(),
            "GET {path} returned the undocumented status {status}"
        );
        let schema = &documented["content"][&content_type]["schema"];
        assert!(
            schema.is_object(),
            "GET {path} {status} returned the undocumented content type {content_type}"
        );
        let body: Value = serde_json::from_slice(&bytes).unwrap();
        let root = json!({ "$ref": schema["$ref"], "components": self.contract["components"] });
        let validator = jsonschema::validator_for(&root).unwrap();
        let errors: Vec<String> = validator.iter_errors(&body).map(|error| error.to_string()).collect();
        assert!(
            errors.is_empty(),
            "GET {path} {status} body {body} breaks the schema: {errors:?}"
        );
        (status, body)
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

#[tokio::test]
async fn every_operation_conforms_to_the_contract() {
    let mut checker = Checker {
        contract: contract(),
        called: BTreeSet::new(),
    };
    let list = "/api/v1/music-works";

    let (status, first) = checker.get(app(Works::Count(51)), list, list).await;
    assert_eq!((status, first["items"].as_array().unwrap().len()), (200, 50));
    let cursor = first["next_cursor"].as_str().unwrap();
    let (status, final_page) = checker
        .get(app(Works::Count(51)), list, &format!("{list}?cursor={cursor}&limit=50"))
        .await;
    assert_eq!((status, final_page["items"].as_array().unwrap().len()), (200, 1));
    assert_eq!(final_page["next_cursor"], Value::Null);

    let (status, invalid) = checker
        .get(
            app(Works::Count(0)),
            list,
            &format!("{list}?limit=51&cursor=x&sort=title"),
        )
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
    let (status, _) = checker.get(app(Works::Failing(refused)), list, list).await;
    assert_eq!(status, 503);
    let bad_row = || AppError::Unexpected("invalid row".to_owned());
    let (status, internal) = checker.get(app(Works::Failing(bad_row)), list, list).await;
    assert_eq!(status, 500);
    assert!(!internal.to_string().contains("invalid row"), "{internal}");

    assert_eq!(
        checker.called,
        checker.operations(),
        "each operation of the contract needs a call in this test"
    );
}
