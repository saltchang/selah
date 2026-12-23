use domain::search::{PersonHit, SearchHit, SearchKey, SearchText, ThemeHit};

use crate::error::{AppError, PortFuture};
use crate::page::{Limit, Page, PageRequest};

/// How many people the results show at most.
pub const PEOPLE_COUNT: usize = 20;

pub trait SearchRepository: Send + Sync {
    /// Up to `count` hits in key order, starting after the key `after`.
    fn search<'a>(
        &'a self,
        text: &'a SearchText,
        after: Option<SearchKey>,
        count: usize,
    ) -> PortFuture<'a, Vec<SearchHit>>;
    /// Up to `count` themes in name order whose name matches the text and that a music work has.
    fn themes<'a>(&'a self, text: &'a SearchText, count: usize) -> PortFuture<'a, Vec<ThemeHit>>;
    /// Up to `count` people whose name matches the text, the best matches first.
    fn people<'a>(&'a self, text: &'a SearchText, count: usize) -> PortFuture<'a, Vec<PersonHit>>;
}

#[derive(Debug, PartialEq, Eq)]
pub struct SearchResults {
    /// The themes whose name matches, on the first page only.
    pub themes: Vec<ThemeHit>,
    /// The people whose name matches, on the first page only.
    pub people: Vec<PersonHit>,
    pub works: Page<SearchHit>,
}

/// Finds the themes and the people whose name matches the text, and the music works whose title, subtitle, catalog
/// number, credited person, theme, scripture reference or lyrics match it, the best matches first.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn search(
    repository: &dyn SearchRepository,
    text: &SearchText,
    request: PageRequest<SearchKey>,
) -> Result<SearchResults, AppError> {
    let rows = repository.search(text, request.after, request.limit.get() + 1).await?;
    let (themes, people) = match request.after {
        None => (
            repository.themes(text, Limit::MAX.get()).await?,
            repository.people(text, PEOPLE_COUNT).await?,
        ),
        Some(_) => (Vec::new(), Vec::new()),
    };
    Ok(SearchResults {
        themes,
        people,
        works: Page::from_lookahead(rows, request.limit),
    })
}

#[cfg(test)]
mod tests;
