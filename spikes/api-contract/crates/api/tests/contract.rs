//! Checks that the server conforms to openapi/openapi.yaml: each documented operation exists,
//! and each response has a documented status, content type and body schema.

use axum::body::Body;
use axum::http::Request;
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

fn spec() -> Value {
    let text = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../openapi/openapi.yaml")).unwrap();
    serde_yaml_ng::from_str(&text).unwrap()
}

async fn app() -> axum::Router {
    let repo = infrastructure::connect(&std::env::var("TEST_DATABASE_URL").unwrap()).await.unwrap();
    api::router(repo)
}

/// Sends one request and checks the response against the operation in the spec.
async fn call(app: &axum::Router, spec: &Value, method: &str, template: &str, path: &str, body: Option<Value>) -> (u16, Value) {
    let request = Request::builder()
        .method(method.to_uppercase().as_str())
        .uri(path)
        .header("content-type", "application/json")
        .body(body.map_or_else(Body::empty, |b| Body::from(b.to_string())))
        .unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status().as_u16();
    let content_type = response.headers()["content-type"].to_str().unwrap().to_owned();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();

    let documented = &spec["paths"][template][method]["responses"][status.to_string()];
    assert!(!documented.is_null(), "{method} {template} returned undocumented status {status}");
    let schema = &documented["content"][&content_type]["schema"];
    assert!(!schema.is_null(), "{method} {template} {status} returned undocumented content type {content_type}");
    let value: Value = serde_json::from_slice(&bytes).unwrap();

    let root = json!({ "$ref": schema["$ref"], "components": spec["components"] });
    let validator = jsonschema::validator_for(&root).unwrap();
    let errors: Vec<String> = validator.iter_errors(&value).map(|e| e.to_string()).collect();
    assert!(errors.is_empty(), "{method} {template} {status} body {value} breaks the schema: {errors:?}");
    (status, value)
}

#[tokio::test]
async fn every_documented_operation_conforms_to_the_spec() {
    let (spec, app) = (spec(), app().await);

    let (status, created) = call(&app, &spec, "post", "/api/v1/songs", "/api/v1/songs", Some(json!({ "title": "奇異恩典" }))).await;
    assert_eq!(status, 201);
    let (status, invalid) = call(&app, &spec, "post", "/api/v1/songs", "/api/v1/songs", Some(json!({ "title": " " }))).await;
    assert_eq!((status, invalid["type"].as_str()), (422, Some("validation")));

    let id = created["id"].as_str().unwrap();
    let (status, found) = call(&app, &spec, "get", "/api/v1/songs/{id}", &format!("/api/v1/songs/{id}"), None).await;
    assert_eq!((status, found["title"].as_str()), (200, Some("奇異恩典")));
    let (status, _) = call(&app, &spec, "get", "/api/v1/songs/{id}", &format!("/api/v1/songs/{}", uuid::Uuid::nil()), None).await;
    assert_eq!(status, 404);

    let operations = spec["paths"].as_object().unwrap().values().map(|p| p.as_object().unwrap().len()).sum::<usize>();
    assert_eq!(operations, 2, "a new operation in the spec needs a case in this test");
}

/// Records a gap that the product must close: axum's `Json` extractor answers a malformed body
/// with `text/plain`, not with the problem details the spec promises for errors.
#[tokio::test]
async fn axum_json_rejection_is_plain_text() {
    let request = Request::builder()
        .method("POST")
        .uri("/api/v1/songs")
        .header("content-type", "application/json")
        .body(Body::from("{"))
        .unwrap();
    let response = app().await.oneshot(request).await.unwrap();
    assert_eq!(response.status().as_u16(), 400);
    assert!(response.headers()["content-type"].to_str().unwrap().starts_with("text/plain"));
}
