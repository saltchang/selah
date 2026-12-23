use crate::shared::{MusicWorkId, ScoreFileId, VersionId, is_printable, text};

const TITLE_MAX_CHARS: usize = 200;
const SUBTITLE_MAX_CHARS: usize = 200;
const PROSE_MAX_CHARS: usize = 10_000;
const YEARS: std::ops::RangeInclusive<u16> = 1..=9999;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LibraryError {
    InvalidTitle,
    InvalidSubtitle,
    InvalidYear,
    InvalidProse,
    InvalidCatalogNumber,
    InvalidKind,
    InvalidLanguage,
    InvalidKey,
    InvalidTimeSignature,
    InvalidBpm,
    InvalidSectionKind,
    InvalidSectionLabel,
    InvalidLyrics,
    InvalidThemeName,
    /// A music work cannot be related to itself.
    RelatedToItself,
    InvalidName,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct WorkTitle(String);

impl WorkTitle {
    /// Trims the title, which must then hold 1 to 200 characters and no control character.
    ///
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidTitle` when the trimmed title breaks that rule.
    pub fn parse(raw: &str) -> Result<Self, LibraryError> {
        text(raw, TITLE_MAX_CHARS, is_printable)
            .map(Self)
            .ok_or(LibraryError::InvalidTitle)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Subtitle(String);

impl Subtitle {
    /// Trims the subtitle, which must then hold 1 to 200 characters and no control character.
    ///
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidSubtitle` when the trimmed subtitle breaks that rule.
    pub fn parse(raw: &str) -> Result<Self, LibraryError> {
        text(raw, SUBTITLE_MAX_CHARS, is_printable)
            .map(Self)
            .ok_or(LibraryError::InvalidSubtitle)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// The year that a music work was written in, from 1 to 9999.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Year(u16);

impl Year {
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidYear` when the year is not from 1 to 9999.
    pub fn new(year: i64) -> Result<Self, LibraryError> {
        u16::try_from(year)
            .ok()
            .filter(|year| YEARS.contains(year))
            .map(Self)
            .ok_or(LibraryError::InvalidYear)
    }

    #[must_use]
    pub const fn get(self) -> u16 {
        self.0
    }
}

/// Plain text with paragraphs, such as the background of a music work.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Prose(String);

impl Prose {
    /// Trims the text and ends each line with `\n`. The text must then hold 1 to 10,000 characters and no control
    /// character except `\n`.
    ///
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidProse` when the text breaks that rule.
    pub fn parse(raw: &str) -> Result<Self, LibraryError> {
        let is_allowed = |character| character == '\n' || is_printable(character);
        text(&raw.replace("\r\n", "\n"), PROSE_MAX_CHARS, is_allowed)
            .map(Self)
            .ok_or(LibraryError::InvalidProse)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// The number of the state of a music work, a version or a person. Each change adds 1, so a client that sends an older revision
/// has not seen the latest change.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Revision(pub u32);

/// What a list of music works shows for one work.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MusicWorkSummary {
    pub id: MusicWorkId,
    pub title: WorkTitle,
    pub version_count: u32,
    pub revision: Revision,
}

/// What members write about a music work besides its title. Each field may be absent.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct WorkDetails {
    pub subtitle: Option<Subtitle>,
    pub year: Option<Year>,
    pub background: Option<Prose>,
    pub interpretation: Option<Prose>,
}

/// A music work with its details.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MusicWork {
    pub summary: MusicWorkSummary,
    pub details: WorkDetails,
}

/// What a change does to one field that may be absent.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub enum FieldChange<T> {
    #[default]
    Keep,
    Clear,
    Set(T),
}

impl<T> FieldChange<T> {
    #[must_use]
    pub fn apply(self, current: Option<T>) -> Option<T> {
        match self {
            Self::Keep => current,
            Self::Clear => None,
            Self::Set(value) => Some(value),
        }
    }
}

/// A change of a music work. A title of `None` keeps the title.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct WorkChange {
    pub title: Option<WorkTitle>,
    pub subtitle: FieldChange<Subtitle>,
    pub year: FieldChange<Year>,
    pub background: FieldChange<Prose>,
    pub interpretation: FieldChange<Prose>,
}

/// A music work to create with its first version.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct NewMusicWork {
    pub title: WorkTitle,
    pub details: WorkDetails,
    pub version: VersionChange,
}

impl WorkChange {
    /// The title and the details of `work` after the change.
    #[must_use]
    pub fn apply(self, work: MusicWork) -> (WorkTitle, WorkDetails) {
        let details = WorkDetails {
            subtitle: self.subtitle.apply(work.details.subtitle),
            year: self.year.apply(work.details.year),
            background: self.background.apply(work.details.background),
            interpretation: self.interpretation.apply(work.details.interpretation),
        };
        (self.title.unwrap_or(work.summary.title), details)
    }
}

mod link;
mod lyrics;
mod person;
pub use person::{
    Credit, CreditRole, CreditTarget, CreditedVersion, Person, PersonCredit, PersonCreditKey, PersonName,
};

mod version;
pub use link::{
    PassageField, RelatedPair, RelatedWork, ScriptureBook, ScripturePassage, ScripturePoint, ScriptureReference, Theme,
    ThemeName,
};
pub use lyrics::{LyricSection, Lyrics, SectionKind, SectionLabel};
pub use version::{
    Bpm, CatalogNumber, Language, MusicalKey, TimeSignature, Version, VersionChange, VersionDetails, VersionKind,
};

/// The largest score file that a member may upload: 50 MB (docs/architecture/README.md#規模上限).
pub const SCORE_FILE_MAX_BYTES: u64 = 50 * 1024 * 1024;

/// The kind of notation of a score file.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ScoreType {
    Staff,
    Numbered,
    Chord,
    Lead,
}

impl ScoreType {
    const ALL: [Self; 4] = [Self::Staff, Self::Numbered, Self::Chord, Self::Lead];

    /// The name the API and the database use.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Staff => "staff",
            Self::Numbered => "numbered",
            Self::Chord => "chord",
            Self::Lead => "lead",
        }
    }

    #[must_use]
    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.as_str() == name)
    }
}

/// The file format of a score file. The server decides it from the file's first bytes, never from its name or
/// `Content-Type` (docs/architecture/architecture.md#樂譜檔儲存, rule 4).
// shortcut: PDF only; add MusicXML and MIDI with the issue that lets members upload them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ScoreFormat {
    Pdf,
}

impl ScoreFormat {
    /// How many first bytes `detect` needs.
    pub const SIGNATURE_BYTES: usize = 5;

    /// The format whose signature the bytes start with.
    #[must_use]
    pub fn detect(first_bytes: &[u8]) -> Option<Self> {
        first_bytes.starts_with(b"%PDF-").then_some(Self::Pdf)
    }

    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Pdf => "pdf",
        }
    }

    #[must_use]
    pub fn parse(name: &str) -> Option<Self> {
        (name == "pdf").then_some(Self::Pdf)
    }

    #[must_use]
    pub const fn media_type(self) -> &'static str {
        match self {
            Self::Pdf => "application/pdf",
        }
    }
}

/// The SHA-256 of a file's content, which is the file's key in the score file store.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ContentHash(pub [u8; 32]);

impl ContentHash {
    #[must_use]
    pub fn to_hex(self) -> String {
        const DIGITS: &[u8; 16] = b"0123456789abcdef";
        self.0
            .iter()
            .flat_map(|byte| [DIGITS[usize::from(byte >> 4)], DIGITS[usize::from(byte & 0xf)]])
            .map(char::from)
            .collect()
    }
}

impl std::fmt::Debug for ContentHash {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.to_hex())
    }
}

/// A version's file of one score type in one format. A version has at most one for each pair, so a new upload
/// replaces the file of the pair.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ScoreFile {
    pub id: ScoreFileId,
    pub version: VersionId,
    pub score_type: ScoreType,
    pub format: ScoreFormat,
    pub hash: ContentHash,
    pub size: u64,
}

#[cfg(test)]
mod tests;
