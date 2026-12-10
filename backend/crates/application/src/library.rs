use domain::library::MusicWorkSummary;
use domain::shared::MusicWorkId;

use crate::error::{AppError, PortFuture};
use crate::page::{Page, PageRequest};

pub trait MusicWorkRepository: Send + Sync {
    /// Up to `count` works in ID order, starting after the work `after`.
    fn list(&self, after: Option<MusicWorkId>, count: usize) -> PortFuture<'_, Vec<MusicWorkSummary>>;
}

/// Lists music works in the order they were created.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn list_music_works(
    repository: &dyn MusicWorkRepository,
    request: PageRequest<MusicWorkId>,
) -> Result<Page<MusicWorkSummary>, AppError> {
    let rows = repository.list(request.after, request.limit.get() + 1).await?;
    Ok(Page::from_lookahead(rows, request.limit))
}

#[cfg(test)]
mod tests;
