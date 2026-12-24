use application::idempotency::IdempotentRequest;
use axum::Json;
use axum::body::{Body, Bytes};
use axum::extract::rejection::JsonRejection;
use axum::extract::{FromRequest, Request};
use axum::http::StatusCode;
use serde::de::DeserializeOwned;

use crate::problem::{FieldError, Problem};
use crate::request::idempotency_key;

/// A JSON request body. A body that the request schema refuses becomes a problem.
pub struct JsonBody<T>(pub T);

impl<S: Send + Sync, T: DeserializeOwned> FromRequest<S> for JsonBody<T> {
    type Rejection = Problem;

    async fn from_request(request: Request, state: &S) -> Result<Self, Problem> {
        let rejection = match Json::<T>::from_request(request, state).await {
            Ok(Json(body)) => return Ok(Self(body)),
            Err(rejection) => rejection,
        };
        Err(match rejection {
            // shortcut: points at the whole body, because serde does not report which field broke the schema.
            JsonRejection::JsonDataError(_) => Problem::validation(vec![FieldError::invalid("")]),
            _ if rejection.status() == StatusCode::PAYLOAD_TOO_LARGE => Problem::too_large(),
            _ => Problem::bad_request(),
        })
    }
}

/// The JSON body of a request that creates a resource, with the request itself when it has an `Idempotency-Key`. Two
/// requests are the same one when their path and the bytes of their body are equal.
pub struct NewResource<T> {
    pub body: T,
    pub request: Option<IdempotentRequest>,
}

impl<S: Send + Sync, T: DeserializeOwned> FromRequest<S> for NewResource<T> {
    type Rejection = Problem;

    async fn from_request(request: Request, state: &S) -> Result<Self, Problem> {
        let (parts, body) = request.into_parts();
        let key = idempotency_key(&parts.headers)?;
        let path = parts.uri.path().to_owned();
        let bytes = Bytes::from_request(Request::new(body), state)
            .await
            .map_err(|rejection| match rejection.status() {
                StatusCode::PAYLOAD_TOO_LARGE => Problem::too_large(),
                _ => Problem::bad_request(),
            })?;
        let request = key.map(|key| IdempotentRequest {
            key,
            content: [path.as_bytes(), b"\n", &bytes].concat(),
        });
        let JsonBody(body) = JsonBody::from_request(Request::from_parts(parts, Body::from(bytes)), state).await?;
        Ok(Self { body, request })
    }
}
