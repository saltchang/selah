use domain::search::{SearchHit, SearchKey, SearchText};

use crate::error::{AppError, PortFuture};
use crate::page::{Page, PageRequest};

pub trait SearchRepository: Send + Sync {
    /// Up to `count` hits in key order, starting after the key `after`.
    fn search<'a>(
        &'a self,
        text: &'a SearchText,
        after: Option<SearchKey>,
        count: usize,
    ) -> PortFuture<'a, Vec<SearchHit>>;
}

/// Finds the music works whose title, subtitle, catalog number or lyrics match the text, the best matches first.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn search(
    repository: &dyn SearchRepository,
    text: &SearchText,
    request: PageRequest<SearchKey>,
) -> Result<Page<SearchHit>, AppError> {
    let rows = repository.search(text, request.after, request.limit.get() + 1).await?;
    Ok(Page::from_lookahead(rows, request.limit))
}

#[cfg(test)]
mod tests;
