use axum::extract::{Request, State};
use axum::http::StatusCode;
use axum::http::header::{self, HeaderName, HeaderValue};
use axum::middleware::Next;
use axum::response::Response;

const CSP: &str = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const HSTS: &str = "max-age=63072000";
const HSTS_WITH_SUBDOMAINS: &str = "max-age=63072000; includeSubDomains";

const FIXED: [(HeaderName, &str); 8] = [
    (header::CONTENT_SECURITY_POLICY, CSP),
    (
        header::CONTENT_SECURITY_POLICY_REPORT_ONLY,
        "require-trusted-types-for 'script'",
    ),
    (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
    (header::REFERRER_POLICY, "same-origin"),
    (
        HeaderName::from_static("permissions-policy"),
        "camera=(), microphone=(), geolocation=(), payment=(), usb=(), fullscreen=(self)",
    ),
    (HeaderName::from_static("cross-origin-opener-policy"), "same-origin"),
    (HeaderName::from_static("cross-origin-resource-policy"), "same-origin"),
    (header::X_FRAME_OPTIONS, "DENY"),
];

/// The headers of `docs/architecture/security.md#http-安全標頭`, sent on every response.
#[derive(Clone, Copy, Default)]
pub struct SecurityHeaders {
    pub hsts_include_subdomains: bool,
}

pub(crate) async fn apply(State(config): State<SecurityHeaders>, request: Request, next: Next) -> Response {
    let cache_control = cache_control(request.uri().path());
    let mut response = next.run(request).await;
    let succeeded = response.status().is_success() || response.status() == StatusCode::NOT_MODIFIED;
    let headers = response.headers_mut();
    for (name, value) in FIXED {
        headers.insert(name, HeaderValue::from_static(value));
    }
    let hsts = if config.hsts_include_subdomains {
        HSTS_WITH_SUBDOMAINS
    } else {
        HSTS
    };
    headers.insert(header::STRICT_TRANSPORT_SECURITY, HeaderValue::from_static(hsts));
    let cache_control = if succeeded { cache_control } else { "no-store" };
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static(cache_control));
    response
}

fn cache_control(path: &str) -> &'static str {
    if path.starts_with("/assets/") {
        return "public, max-age=31536000, immutable";
    }
    if path.starts_with("/api/v1/score-files/") {
        return "private, no-cache";
    }
    if path.starts_with("/health/") || path.starts_with("/api/") {
        return "no-store";
    }
    "no-cache"
}
