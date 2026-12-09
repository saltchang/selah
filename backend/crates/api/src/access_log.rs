use std::time::Instant;

use axum::extract::{MatchedPath, Request};
use axum::middleware::Next;
use axum::response::Response;
use tracing::Instrument;

const UNMATCHED_ROUTE: &str = "static";

pub async fn record(request: Request, next: Next) -> Response {
    let started = Instant::now();
    let method = request.method().to_string();
    let route = request
        .extensions()
        .get::<MatchedPath>()
        .map_or(UNMATCHED_ROUTE, MatchedPath::as_str)
        .to_owned();
    let request_id = request
        .headers()
        .get("x-request-id")
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .to_owned();
    let span = tracing::info_span!("request", request_id);

    let active = metrics::gauge!("http_server_active_requests");
    active.increment(1);
    let response = next.run(request).instrument(span.clone()).await;
    active.decrement(1);

    let status = response.status().as_u16();
    let elapsed = started.elapsed();
    metrics::histogram!(
        "http_server_request_duration_seconds",
        "method" => method.clone(),
        "route" => route.clone(),
        "status_class" => format!("{}xx", status / 100),
    )
    .record(elapsed.as_secs_f64());
    span.in_scope(|| {
        tracing::info!(
            method,
            route,
            status,
            latency_ms = u64::try_from(elapsed.as_millis()).unwrap_or(u64::MAX),
            "request completed"
        );
    });
    response
}
