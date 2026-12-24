use crate::shared::{MusicWorkId, PersonId, ThemeId, VersionId, is_printable, text};

const SEARCH_TEXT_MAX_CHARS: usize = 200;

/// The search text breaks the rule of `SearchText::parse`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct InvalidSearchText;

/// What a member searches for.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SearchText(String);

impl SearchText {
    /// Trims the text, which must then hold 1 to 200 characters and no control character.
    ///
    /// # Errors
    ///
    /// Returns `InvalidSearchText` when the trimmed text breaks that rule.
    pub fn parse(raw: &str) -> Result<Self, InvalidSearchText> {
        text(raw, SEARCH_TEXT_MAX_CHARS, is_printable)
            .map(Self)
            .ok_or(InvalidSearchText)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// What a member can limit the results to.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ResultType {
    /// The music works that match by anything but the lyrics.
    Work,
    Person,
    Theme,
    /// The versions whose lyrics match.
    Lyrics,
}

impl ResultType {
    #[must_use]
    pub fn parse(name: &str) -> Option<Self> {
        match name {
            "work" => Some(Self::Work),
            "person" => Some(Self::Person),
            "theme" => Some(Self::Theme),
            "lyrics" => Some(Self::Lyrics),
            _ => None,
        }
    }
}

/// The conditions that narrow the results. A list accepts any of its values, and an empty one accepts everything. The
/// values have the form that the library stores.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct SearchFilters {
    pub keys: Vec<String>,
    pub time_signatures: Vec<String>,
    pub languages: Vec<String>,
    pub score_types: Vec<String>,
    pub min_bpm: Option<u16>,
    pub max_bpm: Option<u16>,
    /// The names of themes in any letter case, a condition on a music work instead of a version.
    pub themes: Vec<String>,
}

impl SearchFilters {
    /// Whether a version has to meet a condition.
    #[must_use]
    pub fn narrows_versions(&self) -> bool {
        let lists = [&self.keys, &self.time_signatures, &self.languages, &self.score_types];
        lists.into_iter().any(|list| !list.is_empty()) || self.min_bpm.or(self.max_bpm).is_some()
    }

    fn is_empty(&self) -> bool {
        self.themes.is_empty() && !self.narrows_versions()
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InvalidSearch {
    /// The search has no text and no filter.
    Empty,
    /// The most beats per minute are fewer than the least.
    BpmOrder,
}

/// What a member searches for: a text, filters, or both.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SearchQuery {
    text: Option<SearchText>,
    only: Option<ResultType>,
    filters: SearchFilters,
}

impl SearchQuery {
    /// # Errors
    ///
    /// Returns `InvalidSearch` when the search has nothing to search for, or no beats per minute can meet the filters.
    pub fn new(
        text: Option<SearchText>,
        only: Option<ResultType>,
        filters: SearchFilters,
    ) -> Result<Self, InvalidSearch> {
        if text.is_none() && filters.is_empty() {
            return Err(InvalidSearch::Empty);
        }
        if filters.min_bpm.zip(filters.max_bpm).is_some_and(|(min, max)| max < min) {
            return Err(InvalidSearch::BpmOrder);
        }
        Ok(Self { text, only, filters })
    }

    /// The search for the music works that match a text by anything but the lyrics.
    #[must_use]
    pub fn for_works(text: SearchText) -> Self {
        Self {
            text: Some(text),
            only: Some(ResultType::Work),
            filters: SearchFilters::default(),
        }
    }

    #[must_use]
    pub const fn text(&self) -> Option<&SearchText> {
        self.text.as_ref()
    }

    #[must_use]
    pub const fn only(&self) -> Option<ResultType> {
        self.only
    }

    #[must_use]
    pub const fn filters(&self) -> &SearchFilters {
        &self.filters
    }

    /// The text that people or themes match by their name, unless the results leave them out. No filter is a condition
    /// that a person or a theme can meet.
    #[must_use]
    pub fn text_for(&self, kind: ResultType) -> Option<&SearchText> {
        let is_shown = self.filters.is_empty() && self.only.is_none_or(|only| only == kind);
        self.text.as_ref().filter(|_| is_shown)
    }

    #[must_use]
    pub const fn has_works(&self) -> bool {
        !matches!(self.only, Some(ResultType::Person | ResultType::Theme))
    }
}

/// The values that the library has, which a member can filter by.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct FilterOptions {
    pub keys: Vec<String>,
    pub time_signatures: Vec<String>,
    pub languages: Vec<String>,
    pub score_types: Vec<String>,
    pub themes: Vec<String>,
    /// The least and the most beats per minute.
    pub bpm: Option<(u16, u16)>,
}

/// The place of a hit in the results: a lower rank comes first, and hits of one rank are in the order of their works.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct SearchKey {
    pub rank: u8,
    pub work: MusicWorkId,
}

/// A music work that the text matches, with those of its versions that the results show.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SearchHit {
    pub key: SearchKey,
    pub title: String,
    pub subtitle: Option<String>,
    pub versions: Vec<VersionHit>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VersionHit {
    pub id: VersionId,
    pub catalog_number: u32,
    pub kind: String,
    pub language: Option<String>,
    pub key: Option<String>,
    /// The words around the text in the lyrics, when the lyrics match.
    pub lyrics_excerpt: Option<String>,
}

/// A version whose lyrics the text matches.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LyricsHit {
    pub version: VersionId,
    /// The title of the version's music work.
    pub title: String,
    pub catalog_number: u32,
    pub language: Option<String>,
    /// The words around the text in the lyrics.
    pub excerpt: String,
}

/// A theme whose name the text matches.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ThemeHit {
    pub id: ThemeId,
    pub name: String,
}

/// A person whose name the text matches.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PersonHit {
    pub id: PersonId,
    pub name: String,
}

#[cfg(test)]
mod tests;
