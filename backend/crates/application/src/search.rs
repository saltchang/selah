use domain::library::Theme;
use domain::search::{SearchHit, SearchKey, SearchText};

use crate::error::{AppError, PortFuture};
use crate::page::{Limit, Page, PageRequest};

pub trait SearchRepository: Send + Sync {
    /// Up to `count` hits in key order, starting after the key `after`.
    fn search<'a>(
        &'a self,
        text: &'a SearchText,
        after: Option<SearchKey>,
        count: usize,
    ) -> PortFuture<'a, Vec<SearchHit>>;
    /// Up to `count` themes in name order whose name matches the text and that a music work has.
    fn themes<'a>(&'a self, text: &'a SearchText, count: usize) -> PortFuture<'a, Vec<Theme>>;
}

/// Finds the music works whose title, subtitle, catalog number, theme or scripture reference matches the text, the best
/// matches first.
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

/// Finds the themes for the first page of a search. A page that starts after a hit has none.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn search_themes(
    repository: &dyn SearchRepository,
    text: &SearchText,
    request: PageRequest<SearchKey>,
) -> Result<Vec<Theme>, AppError> {
    if request.after.is_some() {
        return Ok(Vec::new());
    }
    repository.themes(text, Limit::MAX.get()).await
}

#[cfg(test)]
mod tests;
