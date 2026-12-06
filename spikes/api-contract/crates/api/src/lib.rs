//! Interface layer: HTTP routes, request and response types, and the mapping from errors to RFC 9457 problem details.

use application::{AppError, SongRepository};
use axum::extract::{Path, State};
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use domain::Song;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use uuid::Uuid;

#[derive(Serialize)]
struct SongResponse {
    id: Uuid,
    title: String,
}

impl From<Song> for SongResponse {
    fn from(song: Song) -> Self {
        Self { id: song.id, title: song.title.as_str().to_owned() }
    }
}

#[derive(Deserialize)]
struct CreateSongRequest {
    title: String,
}

#[derive(Serialize)]
struct Problem {
    r#type: &'static str,
    title: &'static str,
    status: u16,
    detail: String,
}

struct ApiError(AppError);

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, kind, title) = match &self.0 {
            AppError::NotFound(_) => (StatusCode::NOT_FOUND, "not-found", "Resource not found"),
            AppError::Invalid(_) => (StatusCode::UNPROCESSABLE_ENTITY, "validation", "Invalid input"),
            AppError::Storage(_) => (StatusCode::INTERNAL_SERVER_ERROR, "internal", "Internal error"),
        };
        let detail = match status {
            StatusCode::INTERNAL_SERVER_ERROR => "The server could not complete the request.".to_owned(),
            _ => self.0.to_string(),
        };
        let body = Problem { r#type: kind, title, status: status.as_u16(), detail };
        (status, [(header::CONTENT_TYPE, "application/problem+json")], Json(body)).into_response()
    }
}

async fn get_song<R: SongRepository>(
    State(repo): State<Arc<R>>,
    Path(id): Path<Uuid>,
) -> Result<Json<SongResponse>, ApiError> {
    application::get_song(repo.as_ref(), id).await.map(|s| Json(s.into())).map_err(ApiError)
}

async fn create_song<R: SongRepository>(
    State(repo): State<Arc<R>>,
    Json(body): Json<CreateSongRequest>,
) -> Result<(StatusCode, Json<SongResponse>), ApiError> {
    application::create_song(repo.as_ref(), &body.title)
        .await
        .map(|s| (StatusCode::CREATED, Json(s.into())))
        .map_err(ApiError)
}

pub fn router<R: SongRepository + 'static>(repo: R) -> Router {
    Router::new()
        .route("/api/v1/songs", axum::routing::post(create_song::<R>))
        .route("/api/v1/songs/{id}", get(get_song::<R>))
        .with_state(Arc::new(repo))
}
