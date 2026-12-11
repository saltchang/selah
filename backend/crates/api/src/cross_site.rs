use axum::extract::Request;
use axum::http::HeaderMap;
use axum::http::header::{HOST, ORIGIN};
use axum::middleware::Next;
use axum::response::Response;

use crate::problem::Problem;

/// Refuses a request that changes data when the browser tells that another site sent it, against CSRF
/// (docs/architecture/security.md#threat-model, threat 3). A client that is not a browser sends neither header.
pub async fn refuse(request: Request, next: Next) -> Result<Response, Problem> {
    if request.method().is_safe() || is_same_origin(request.headers()) {
        return Ok(next.run(request).await);
    }
    Err(Problem::forbidden())
}

/// Reads `Sec-Fetch-Site`, and `Origin` from a browser that does not send `Sec-Fetch-Site`.
fn is_same_origin(headers: &HeaderMap) -> bool {
    let text = |name| headers.get(name).map(|value| value.to_str().unwrap_or_default());
    if let Some(site) = text("sec-fetch-site") {
        return matches!(site, "same-origin" | "none");
    }
    let Some(origin) = text(ORIGIN.as_str()) else {
        return true;
    };
    let origin_host = origin.split_once("://").map(|(_, host)| host);
    origin_host.is_some() && origin_host == text(HOST.as_str())
}
