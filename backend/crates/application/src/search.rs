use domain::search::{FilterOptions, PersonHit, ResultType, SearchHit, SearchKey, SearchQuery, SearchText, ThemeHit};

use crate::error::{AppError, PortFuture};
use crate::page::{Limit, Page, PageRequest};

/// How many people the results show at most.
pub const PEOPLE_COUNT: usize = 20;

pub trait SearchRepository: Send + Sync {
    /// Up to `count` hits in key order, starting after the key `after`.
    fn search<'a>(
        &'a self,
        query: &'a SearchQuery,
        after: Option<SearchKey>,
        count: usize,
    ) -> PortFuture<'a, Vec<SearchHit>>;
    /// Up to `count` themes in name order whose name matches the text and that a music work has.
    fn themes<'a>(&'a self, text: &'a SearchText, count: usize) -> PortFuture<'a, Vec<ThemeHit>>;
    /// Up to `count` people whose name matches the text, the best matches first.
    fn people<'a>(&'a self, text: &'a SearchText, count: usize) -> PortFuture<'a, Vec<PersonHit>>;
    /// The values that the versions and the music works have.
    fn filter_options(&self) -> PortFuture<'_, FilterOptions>;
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
/// number, credited person, theme, scripture reference or lyrics match it and that meet the filters, the best matches
/// first.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn search(
    repository: &dyn SearchRepository,
    query: &SearchQuery,
    request: PageRequest<SearchKey>,
) -> Result<SearchResults, AppError> {
    let rows = if query.has_works() {
        repository.search(query, request.after, request.limit.get() + 1).await?
    } else {
        Vec::new()
    };
    let named = |kind| query.text_for(kind).filter(|_| request.after.is_none());
    let themes = match named(ResultType::Theme) {
        Some(text) => repository.themes(text, Limit::MAX.get()).await?,
        None => Vec::new(),
    };
    let people = match named(ResultType::Person) {
        Some(text) => repository.people(text, PEOPLE_COUNT).await?,
        None => Vec::new(),
    };
    Ok(SearchResults {
        themes,
        people,
        works: Page::from_lookahead(rows, request.limit),
    })
}

/// The values that a member can filter a search by.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn filter_options(repository: &dyn SearchRepository) -> Result<FilterOptions, AppError> {
    repository.filter_options().await
}

#[cfg(test)]
mod tests;
