use application::error::AppError;
use axum::extract::Request;
use axum::http::{HeaderValue, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use serde::Serialize;

const CONTENT_TYPE: &str = "application/problem+json";

/// An RFC 9457 problem. `render` writes it as the response body, with the request's ID.
#[derive(Clone, Debug, Serialize)]
pub struct Problem {
    #[serde(rename = "type")]
    kind: &'static str,
    title: &'static str,
    status: u16,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    errors: Vec<FieldError>,
}

/// One invalid field of a request: a JSON pointer and a message code that the client translates.
#[derive(Clone, Debug, Serialize)]
pub struct FieldError {
    pub pointer: String,
    pub code: &'static str,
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

    const fn timeout() -> Self {
        Self::new(
            StatusCode::REQUEST_TIMEOUT,
            "/problems/timeout",
            "The server did not complete the request in time.",
        )
    }

    const fn too_large() -> Self {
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
