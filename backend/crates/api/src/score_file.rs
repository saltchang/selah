use std::ops::Range;
use std::sync::Arc;

use application::error::{AppError, PortFuture};
use application::library::score_file::{ByteStream, get_score_file, list_versions, read_score_file, upload_score_file};
use axum::body::{Body, BodyDataStream};
use axum::extract::{Path, State};
use axum::http::header::{ACCEPT_RANGES, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE, ETAG, IF_NONE_MATCH, RANGE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::{Extension, Json};
use domain::library::{SCORE_FILE_MAX_BYTES, ScoreFile, ScoreType, VersionSummary};
use domain::shared::{Actor, MusicWorkId, ScoreFileId, VersionId};
use futures_util::StreamExt;
use serde::Serialize;
use tower_http::timeout::TimeoutError;
use uuid::Uuid;

use crate::AppState;
use crate::problem::{FieldError, Problem};

#[derive(Serialize)]
pub struct VersionList {
    items: Vec<VersionItem>,
}

#[derive(Serialize)]
pub struct VersionItem {
    id: Uuid,
    catalog_number: u32,
    score_files: Vec<ScoreFileItem>,
}

#[derive(Serialize)]
pub struct ScoreFileItem {
    id: Uuid,
    score_type: &'static str,
    format: &'static str,
    size: u64,
}

impl From<ScoreFile> for ScoreFileItem {
    fn from(file: ScoreFile) -> Self {
        Self {
            id: file.id.as_uuid(),
            score_type: file.score_type.as_str(),
            format: file.format.as_str(),
            size: file.size,
        }
    }
}

impl From<VersionSummary> for VersionItem {
    fn from(version: VersionSummary) -> Self {
        Self {
            id: version.id.as_uuid(),
            catalog_number: version.catalog_number,
            score_files: version.score_files.into_iter().map(ScoreFileItem::from).collect(),
        }
    }
}

pub async fn versions(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> Result<Json<VersionList>, Problem> {
    let work = uuid(&id).map(MusicWorkId::new)?;
    let versions = list_versions(state.score_files.as_ref(), work).await?;
    Ok(Json(VersionList {
        items: versions.into_iter().map(VersionItem::from).collect(),
    }))
}

pub async fn upload(
    State(state): State<Arc<AppState>>,
    Extension(actor): Extension<Actor>,
    Path((id, score_type)): Path<(String, String)>,
    headers: HeaderMap,
    body: Body,
) -> Result<Json<ScoreFileItem>, Problem> {
    let version = uuid(&id).map(VersionId::new)?;
    let score_type =
        ScoreType::parse(&score_type).ok_or_else(|| Problem::validation(vec![FieldError::invalid("/score_type")]))?;
    let declared = headers
        .get(CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok()?.parse::<u64>().ok());
    if declared.is_some_and(|length| length > SCORE_FILE_MAX_BYTES) {
        return Err(Problem::too_large());
    }
    let mut bytes = RequestBytes {
        body: body.into_data_stream(),
        idle: false,
    };
    let file = upload_score_file(
        state.score_files.as_ref(),
        state.score_store.as_ref(),
        state.clock.as_ref(),
        &actor,
        version,
        score_type,
        &mut bytes,
    )
    .await
    .map_err(|error| if bytes.idle { Problem::timeout() } else { error.into() })?;
    Ok(Json(file.into()))
}

/// Streams the file, or the one byte range that `Range` asks for. `Cache-Control: private, no-cache` from
/// `security_headers` makes the browser revalidate its cached copy with `If-None-Match` before each use
/// (docs/architecture/architecture.md#樂譜檔儲存, rule 5).
pub async fn download(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    headers: HeaderMap,
) -> Result<Response, Problem> {
    let id = uuid(&id).map(ScoreFileId::new)?;
    let file = get_score_file(state.score_files.as_ref(), id).await?;
    let etag = format!("\"{}\"", file.hash.to_hex());
    let common = [(ETAG, etag.clone()), (ACCEPT_RANGES, "bytes".to_owned())];
    if headers
        .get(IF_NONE_MATCH)
        .is_some_and(|value| value.as_bytes() == etag.as_bytes())
    {
        return Ok((StatusCode::NOT_MODIFIED, common).into_response());
    }
    let requested = headers
        .get(RANGE)
        .and_then(|value| value.to_str().ok())
        .map(|value| byte_range(value, file.size));
    let (status, range) = match requested {
        Some(Ok(Some(range))) => (StatusCode::PARTIAL_CONTENT, range),
        Some(Err(Unsatisfiable)) => {
            let size = [(CONTENT_RANGE, format!("bytes */{}", file.size))];
            return Ok((size, Problem::range_not_satisfiable()).into_response());
        }
        Some(Ok(None)) | None => (StatusCode::OK, 0..file.size),
    };
    let content_range = format!("bytes {}-{}/{}", range.start, range.end.saturating_sub(1), file.size);
    let length = range.end - range.start;
    let bytes = read_score_file(state.score_store.as_ref(), &file, range).await?;
    let mut response = (status, common, Body::from_stream(chunks(bytes))).into_response();
    let response_headers = response.headers_mut();
    response_headers.insert(CONTENT_TYPE, HeaderValue::from_static(file.format.media_type()));
    response_headers.insert(CONTENT_LENGTH, HeaderValue::from(length));
    if status == StatusCode::PARTIAL_CONTENT {
        response_headers.insert(
            CONTENT_RANGE,
            HeaderValue::from_str(&content_range).map_err(|_| Problem::internal())?,
        );
    }
    Ok(response)
}

fn uuid(id: &str) -> Result<Uuid, Problem> {
    Uuid::parse_str(id).map_err(|_| Problem::not_found())
}

#[derive(Debug, PartialEq, Eq)]
struct Unsatisfiable;

/// The one byte range of a `Range` value within a file of `size` bytes (RFC 9110, section 14.1.2). A value with more
/// than one range, or that is not a byte range, gives `None`: the server then sends the whole file.
fn byte_range(value: &str, size: u64) -> Result<Option<Range<u64>>, Unsatisfiable> {
    let Some((first, last)) = value
        .strip_prefix("bytes=")
        .filter(|spec| !spec.contains(','))
        .and_then(|spec| spec.trim().split_once('-'))
    else {
        return Ok(None);
    };
    let range = match (first.parse::<u64>().ok(), last.parse::<u64>().ok()) {
        (Some(first), Some(last)) if first <= last => first..last.saturating_add(1).min(size),
        (Some(first), None) if last.is_empty() => first..size,
        (None, Some(suffix)) if first.is_empty() && suffix > 0 => size.saturating_sub(suffix)..size,
        _ => return Ok(None),
    };
    if range.start < size {
        Ok(Some(range))
    } else {
        Err(Unsatisfiable)
    }
}

struct RequestBytes {
    body: BodyDataStream,
    /// The client sent no data for the upload idle timeout.
    idle: bool,
}

impl ByteStream for RequestBytes {
    fn next_chunk(&mut self) -> PortFuture<'_, Option<Vec<u8>>> {
        Box::pin(async move {
            match self.body.next().await {
                Some(Ok(bytes)) => Ok(Some(bytes.to_vec())),
                Some(Err(error)) => {
                    let error = error.into_inner();
                    self.idle = error.is::<TimeoutError>();
                    Err(AppError::Unexpected(format!("the request body broke off: {error}")))
                }
                None => Ok(None),
            }
        })
    }
}

/// The stream's chunks as a response body. A failure in the middle ends the body early, so the client sees a short
/// response.
fn chunks(bytes: Box<dyn ByteStream>) -> impl futures_util::Stream<Item = std::io::Result<Vec<u8>>> + Send {
    futures_util::stream::unfold(Some(bytes), |bytes| async move {
        let mut bytes = bytes?;
        match bytes.next_chunk().await {
            Ok(Some(chunk)) => Some((Ok(chunk), Some(bytes))),
            Ok(None) => None,
            Err(error) => {
                tracing::error!(?error, "reading a score file failed while sending it");
                Some((Err(std::io::Error::other(format!("{error:?}"))), None))
            }
        }
    })
}

#[cfg(test)]
mod tests;
