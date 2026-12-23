use domain::search::{PersonHit, SearchHit, SearchKey, SearchText};

use crate::error::{AppError, PortFuture};
use crate::page::{Page, PageRequest};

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
    /// Up to `count` people whose name matches the text, the best matches first.
    fn people<'a>(&'a self, text: &'a SearchText, count: usize) -> PortFuture<'a, Vec<PersonHit>>;
}

#[derive(Debug, PartialEq, Eq)]
pub struct SearchResults {
    /// The people whose name matches, on the first page only.
    pub people: Vec<PersonHit>,
    pub works: Page<SearchHit>,
}

/// Finds the people whose name matches the text, and the music works whose title, subtitle, catalog number, credited
/// person or lyrics match it, the best matches first.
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
    let people = match request.after {
        None => repository.people(text, PEOPLE_COUNT).await?,
        Some(_) => Vec::new(),
    };
    Ok(SearchResults {
        people,
        works: Page::from_lookahead(rows, request.limit),
    })
}

#[cfg(test)]
mod tests;
