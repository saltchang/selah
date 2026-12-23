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
