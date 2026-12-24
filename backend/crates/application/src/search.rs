use std::ops::RangeInclusive;

use domain::search::{
    FilterOptions, LyricsHit, PersonHit, ResultType, SearchHit, SearchKey, SearchQuery, SearchText, ThemeHit,
};
use domain::shared::MusicWorkId;

use crate::error::{AppError, PortFuture};
use crate::page::{Limit, Page, PageRequest};

/// How many people the results show at most.
pub const PEOPLE_COUNT: usize = 20;

/// How many suggestions of each kind the search box shows at most.
pub const SUGGESTION_COUNT: usize = 3;

/// The ranks of the works whose whole title, or a part of the title or the subtitle, matches.
const TITLE_RANKS: RangeInclusive<u8> = 1..=2;
/// The last rank of the works whose own title, subtitle or catalog number matches.
const LAST_OWN_RANK: u8 = 3;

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
    /// Up to `count` versions whose lyrics match the text, in the order of their works and then of their catalog numbers.
    fn lyrics<'a>(&'a self, text: &'a SearchText, count: usize) -> PortFuture<'a, Vec<LyricsHit>>;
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

/// A music work whose title, subtitle or catalog number the text matches.
#[derive(Debug, PartialEq, Eq)]
pub struct WorkSuggestion {
    pub id: MusicWorkId,
    pub title: String,
    pub subtitle: Option<String>,
    /// The catalog number that matches, when the title and the subtitle do not decide the place of the work.
    pub catalog_number: Option<u32>,
}

/// Up to `SUGGESTION_COUNT` matches of each kind.
#[derive(Debug, PartialEq, Eq)]
pub struct Suggestions {
    pub works: Vec<WorkSuggestion>,
    pub people: Vec<PersonHit>,
    pub themes: Vec<ThemeHit>,
    pub lyrics: Vec<LyricsHit>,
}

/// Finds what the search box suggests for the text, in the order of the search results.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn suggest(repository: &dyn SearchRepository, text: &SearchText) -> Result<Suggestions, AppError> {
    let query = SearchQuery::for_works(text.clone());
    let hits = repository.search(&query, None, SUGGESTION_COUNT).await?;
    Ok(Suggestions {
        works: hits
            .into_iter()
            .filter(|hit| hit.key.rank <= LAST_OWN_RANK)
            .map(|hit| work_suggestion(hit, text))
            .collect(),
        people: repository.people(text, SUGGESTION_COUNT).await?,
        themes: repository.themes(text, SUGGESTION_COUNT).await?,
        lyrics: repository.lyrics(text, SUGGESTION_COUNT).await?,
    })
}

fn work_suggestion(hit: SearchHit, text: &SearchText) -> WorkSuggestion {
    let catalog_number = if TITLE_RANKS.contains(&hit.key.rank) {
        None
    } else {
        hit.versions
            .iter()
            .map(|version| version.catalog_number)
            .find(|number| number.to_string().starts_with(text.as_str()))
    };
    WorkSuggestion {
        id: hit.key.work,
        title: hit.title,
        subtitle: hit.subtitle,
        catalog_number,
    }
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
