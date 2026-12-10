use std::sync::Arc;

use application::readiness::check_readiness;
use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use serde_json::{Map, Value, json};

use crate::AppState;

pub async fn live() -> StatusCode {
    StatusCode::OK
}

pub async fn ready(State(state): State<Arc<AppState>>) -> (StatusCode, Json<Value>) {
    let readiness = check_readiness(&state.probes).await;
    let checks: Map<String, Value> = readiness
        .checks
        .iter()
        .map(|(name, passed)| ((*name).to_owned(), json!(if *passed { "pass" } else { "fail" })))
        .collect();
    let status = if readiness.is_ready() {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    (status, Json(json!({ "checks": checks })))
}
