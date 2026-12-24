use std::time::Duration;

use application::error::AppError;
use axum::extract::Request;
use axum::http::{HeaderValue, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use serde::Serialize;

use crate::request::IDEMPOTENCY_KEY;

const CONTENT_TYPE: &str = "application/problem+json";

/// An RFC 9457 problem. `render` writes it as the response body, with the request's ID.
#[derive(Clone, Debug, Serialize)]
pub struct Problem {
    #[serde(rename = "type")]
    kind: &'static str,
    title: &'static str,
    status: u16,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub errors: Vec<FieldError>,
    #[serde(skip)]
    retry_after_seconds: Option<u64>,
}

/// One invalid field of a request: a JSON pointer and a message code that the client translates.
#[derive(Clone, Debug, Serialize)]
pub struct FieldError {
    pub pointer: String,
    pub code: &'static str,
}

impl FieldError {
    pub fn invalid(pointer: &str) -> Self {
        Self {
            pointer: pointer.to_owned(),
            code: "invalid",
        }
    }

    /// The error of a query parameter that the operation does not have.
    pub fn unknown(name: &str) -> Self {
        Self {
            pointer: parameter_pointer(name),
            code: "unknown",
        }
    }
}

/// The JSON pointer of the query parameter with the name.
pub fn parameter_pointer(name: &str) -> String {
    format!("/{}", name.replace('~', "~0").replace('/', "~1"))
}

#[derive(Serialize)]
struct Body<'a> {
    #[serde(flatten)]
    problem: &'a Problem,
    request_id: &'a str,
}

impl Problem {
    const fn new(status: StatusCode, kind: &'static str, title: &'static str) -> Self {
        Self {
            kind,
            title,
            status: status.as_u16(),
            errors: Vec::new(),
            retry_after_seconds: None,
        }
    }

    pub fn validation(errors: Vec<FieldError>) -> Self {
        Self {
            errors,
            ..Self::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "/problems/validation",
                "The request is not valid.",
            )
        }
    }

    /// The problem of an object that lies at `pointer` in the request body.
    pub fn within(self, pointer: &str) -> Self {
        let errors = self.errors.into_iter().map(|error| FieldError {
            pointer: format!("{pointer}{}", error.pointer),
            ..error
        });
        Self {
            errors: errors.collect(),
            ..self
        }
    }

    pub const fn timeout() -> Self {
        Self::new(
            StatusCode::REQUEST_TIMEOUT,
            "/problems/timeout",
            "The server did not complete the request in time.",
        )
    }

    pub const fn bad_request() -> Self {
        Self::new(
            StatusCode::BAD_REQUEST,
            "/problems/bad-request",
            "The request body is not JSON, or its content type is not application/json.",
        )
    }

    pub const fn too_large() -> Self {
        Self::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "/problems/too-large",
            "The request body is too large.",
        )
    }

    pub const fn not_found() -> Self {
        Self::new(
            StatusCode::NOT_FOUND,
            "/problems/not-found",
            "The resource does not exist.",
        )
    }

    pub const fn unauthenticated() -> Self {
        Self::new(
            StatusCode::UNAUTHORIZED,
            "/problems/unauthenticated",
            "The request has no valid session, or the credentials do not match.",
        )
    }

    pub const fn session_revoked() -> Self {
        Self::new(
            StatusCode::UNAUTHORIZED,
            "/problems/session-revoked",
            "The session was revoked. The device deletes its offline storage.",
        )
    }

    pub const fn forbidden() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "/problems/forbidden",
            "The member may not do this, or another site sent the request.",
        )
    }

    const fn mfa_required() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "/problems/mfa-required",
            "The member must set up MFA before they do anything else.",
        )
    }

    const fn reauthentication_required() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "/problems/reauthentication-required",
            "The member must verify their identity again before this operation.",
        )
    }

    const fn passkey_required() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "/problems/passkey-required",
            "The member must have MFA, so they sign in with their passkey.",
        )
    }

    const fn last_mfa() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "/problems/last-mfa",
            "The member must have MFA and has no other.",
        )
    }

    pub const fn range_not_satisfiable() -> Self {
        Self::new(
            StatusCode::RANGE_NOT_SATISFIABLE,
            "/problems/range-not-satisfiable",
            "The range lies outside the file.",
        )
    }

    pub const fn conflict() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "/problems/conflict",
            "The change conflicts with another resource.",
        )
    }

    pub const fn precondition_failed() -> Self {
        Self::new(
            StatusCode::PRECONDITION_FAILED,
            "/problems/precondition-failed",
            "The resource changed after the revision in If-Match. Load it again.",
        )
    }

    pub const fn precondition_required() -> Self {
        Self::new(
            StatusCode::PRECONDITION_REQUIRED,
            "/problems/precondition-required",
            "The request needs an If-Match header with the resource's revision.",
        )
    }

    /// The response carries `Retry-After`, in whole seconds rounded up.
    fn rate_limited(retry_after: Duration) -> Self {
        let seconds = retry_after.as_secs() + u64::from(retry_after.subsec_nanos() > 0);
        Self {
            retry_after_seconds: Some(seconds),
            ..Self::new(
                StatusCode::TOO_MANY_REQUESTS,
                "/problems/rate-limited",
                "Too many requests. Try again later.",
            )
        }
    }

    const fn method_not_allowed() -> Self {
        Self::new(
            StatusCode::METHOD_NOT_ALLOWED,
            "/problems/method-not-allowed",
            "The resource does not support the method.",
        )
    }

    pub const fn internal() -> Self {
        Self::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "/problems/internal",
            "The server could not complete the request.",
        )
    }

    const fn unavailable() -> Self {
        Self::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "/problems/unavailable",
            "A service the server needs is unavailable.",
        )
    }
}

impl From<AppError> for Problem {
    fn from(error: AppError) -> Self {
        match error {
            AppError::NotFound => Self::not_found(),
            AppError::Unauthenticated => Self::unauthenticated(),
            AppError::SessionRevoked => Self::session_revoked(),
            AppError::MfaRequired => Self::mfa_required(),
            AppError::ReauthenticationRequired => Self::reauthentication_required(),
            AppError::PasskeyRequired => Self::passkey_required(),
            AppError::LastMfa => Self::last_mfa(),
            AppError::Forbidden => Self::forbidden(),
            AppError::Conflict => Self::conflict(),
            AppError::PreconditionFailed => Self::precondition_failed(),
            AppError::RateLimited(retry_after) => Self::rate_limited(retry_after),
            AppError::TooLarge => Self::too_large(),
            AppError::WrongPassword => Self::validation(vec![FieldError::invalid("/password")]),
            AppError::WrongCode => Self::validation(vec![FieldError::invalid("/code")]),
            AppError::PasskeyRefused => Self::validation(vec![FieldError::invalid("/credential")]),
            AppError::CatalogNumberTaken => Self::validation(vec![FieldError {
                pointer: "/catalog_number".to_owned(),
                code: "taken",
            }]),
            AppError::IdempotencyKeyReused => Self::validation(vec![FieldError {
                pointer: IDEMPOTENCY_KEY.to_owned(),
                code: "reused",
            }]),
            AppError::UnsupportedFormat => Self::validation(vec![FieldError {
                pointer: String::new(),
                code: "unsupported_format",
            }]),
            AppError::Unavailable(reason) => {
                tracing::error!(reason, "a dependency is unavailable");
                Self::unavailable()
            }
            AppError::Unexpected(reason) => {
                tracing::error!(reason, "unexpected error");
                Self::internal()
            }
        }
    }
}

impl IntoResponse for Problem {
    fn into_response(self) -> Response {
        let status = StatusCode::from_u16(self.status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
        let mut response = (status, [(header::CONTENT_TYPE, HeaderValue::from_static(CONTENT_TYPE))]).into_response();
        if let Some(seconds) = self.retry_after_seconds {
            response
                .headers_mut()
                .insert(header::RETRY_AFTER, HeaderValue::from(seconds));
        }
        response.extensions_mut().insert(self);
        response
    }
}

pub async fn not_found() -> Problem {
    Problem::not_found()
}

pub async fn method_not_allowed() -> Problem {
    Problem::method_not_allowed()
}

/// Writes the body of a problem response, which needs the request ID that only the request holds.
pub async fn render(request: Request, next: Next) -> Response {
    let request_id = request
        .headers()
        .get("x-request-id")
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .to_owned();
    let response = next.run(request).await;
    let layer_problem = match response.status() {
        StatusCode::REQUEST_TIMEOUT => Some(Problem::timeout()),
        StatusCode::PAYLOAD_TOO_LARGE => Some(Problem::too_large()),
        _ => None,
    };
    let response = layer_problem.map_or(response, IntoResponse::into_response);
    let Some(problem) = response.extensions().get::<Problem>().cloned() else {
        return response;
    };
    let body = Body {
        problem: &problem,
        request_id: &request_id,
    };
    let (parts, _) = response.into_parts();
    let bytes = serde_json::to_vec(&body).unwrap_or_default();
    Response::from_parts(parts, bytes.into())
}

#[cfg(test)]
mod tests;
