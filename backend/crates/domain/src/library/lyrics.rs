use super::{LibraryError, Prose};
use crate::shared::{is_printable, text};

const LABEL_MAX_CHARS: usize = 20;
const MAX_SECTIONS: usize = 50;
const TEXT_MAX_CHARS: usize = 10_000;

/// The part that a section has in a song.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SectionKind {
    Verse,
    Chorus,
    Bridge,
    Tag,
    Intro,
}

impl SectionKind {
    const ALL: [Self; 5] = [Self::Verse, Self::Chorus, Self::Bridge, Self::Tag, Self::Intro];

    /// The name the API and the database use.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Verse => "verse",
            Self::Chorus => "chorus",
            Self::Bridge => "bridge",
            Self::Tag => "tag",
            Self::Intro => "intro",
        }
    }

    /// # Errors
    ///
    /// Returns `LibraryError::InvalidSectionKind` when no kind has the name.
    pub fn parse(name: &str) -> Result<Self, LibraryError> {
        Self::ALL
            .into_iter()
            .find(|kind| kind.as_str() == name)
            .ok_or(LibraryError::InvalidSectionKind)
    }
}

/// The short name of a section, such as `V1` or `C`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SectionLabel(String);

impl SectionLabel {
    /// Trims the label, which must then hold 1 to 20 characters and no control character.
    ///
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidSectionLabel` when the trimmed label breaks that rule.
    pub fn parse(raw: &str) -> Result<Self, LibraryError> {
        text(raw, LABEL_MAX_CHARS, is_printable)
            .map(Self)
            .ok_or(LibraryError::InvalidSectionLabel)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// A part of the lyrics, such as a verse.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LyricSection {
    pub kind: SectionKind,
    pub label: SectionLabel,
    pub text: Prose,
}

/// The sections of a version in their order. A version without lyrics has no section.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Lyrics(Vec<LyricSection>);

impl Lyrics {
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidLyrics` when there are more than 50 sections, or when their texts together hold
    /// more than 10,000 characters.
    pub fn new(sections: Vec<LyricSection>) -> Result<Self, LibraryError> {
        let characters: usize = sections
            .iter()
            .map(|section| section.text.as_str().chars().count())
            .sum();
        (sections.len() <= MAX_SECTIONS && characters <= TEXT_MAX_CHARS)
            .then_some(Self(sections))
            .ok_or(LibraryError::InvalidLyrics)
    }

    #[must_use]
    pub fn sections(&self) -> &[LyricSection] {
        &self.0
    }
}

#[cfg(test)]
mod tests;
