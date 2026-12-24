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
    Bpm, CatalogNumber, Language, MusicalKey, RecentVersion, TimeSignature, Version, VersionChange, VersionDetails,
    VersionKind,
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

/// The file format of a score file. The server decides it from the file's first and last bytes, never from its name or
/// `Content-Type` (docs/architecture/architecture.md#樂譜檔儲存, rule 4).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ScoreFormat {
    Pdf,
    /// `MusicXML` as text (`.musicxml`).
    MusicXml,
    /// `MusicXML` in a ZIP container (`.mxl`).
    CompressedMusicXml,
    Midi,
}

impl ScoreFormat {
    const ALL: [Self; 4] = [Self::Pdf, Self::MusicXml, Self::CompressedMusicXml, Self::Midi];

    /// How many first bytes `detect` needs. The root element of a `MusicXML` file comes after its XML declaration,
    /// comments and document type.
    pub const SIGNATURE_BYTES: usize = 4096;

    /// How many last bytes `detect` needs. A ZIP file ends with the list of its entries.
    // shortcut: a compressed `MusicXML` file with a longer list, about 800 entries, is refused; read more when one is.
    pub const DIRECTORY_BYTES: usize = 64 * 1024;

    /// The format that the first and the last bytes of the file show.
    #[must_use]
    pub fn detect(first_bytes: &[u8], last_bytes: &[u8]) -> Option<Self> {
        if first_bytes.starts_with(b"%PDF-") {
            return Some(Self::Pdf);
        }
        if first_bytes.starts_with(b"MThd\0\0\0\x06") {
            return Some(Self::Midi);
        }
        if first_bytes.starts_with(b"PK\x03\x04") && holds_a_musicxml_score(first_bytes, last_bytes) {
            return Some(Self::CompressedMusicXml);
        }
        has_a_musicxml_root(first_bytes).then_some(Self::MusicXml)
    }

    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Pdf => "pdf",
            Self::MusicXml => "musicxml",
            Self::CompressedMusicXml => "mxl",
            Self::Midi => "midi",
        }
    }

    #[must_use]
    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|format| format.as_str() == name)
    }

    #[must_use]
    pub const fn media_type(self) -> &'static str {
        match self {
            Self::Pdf => "application/pdf",
            Self::MusicXml => "application/vnd.recordare.musicxml+xml",
            Self::CompressedMusicXml => "application/vnd.recordare.musicxml",
            Self::Midi => "audio/midi",
        }
    }
}

/// Whether a ZIP file is compressed `MusicXML`: it has the container file that `MusicXML` requires and a score. An EPUB
/// file has the container file too, so a `mimetype` entry must come first and name `MusicXML`. The names of the entries
/// tell this without decompressing the file.
fn holds_a_musicxml_score(first_bytes: &[u8], last_bytes: &[u8]) -> bool {
    let names = zip_entry_names(last_bytes).unwrap_or_default();
    let has_score = names
        .iter()
        .any(|name| !name.starts_with(b"META-INF/") && (name.ends_with(b".musicxml") || name.ends_with(b".xml")));
    let media_type = [b"mimetype", ScoreFormat::CompressedMusicXml.media_type().as_bytes()].concat();
    let is_another_type = names.contains(&b"mimetype".as_slice())
        && !first_bytes
            .get(30..)
            .is_some_and(|entry| entry.starts_with(&media_type));
    names.contains(&b"META-INF/container.xml".as_slice()) && has_score && !is_another_type
}

/// The names in the central directory of a ZIP file, which ends the file. `None` when the bytes do not hold all of it.
fn zip_entry_names(last_bytes: &[u8]) -> Option<Vec<&[u8]>> {
    let number = |bytes: &[u8], at: usize| Some(usize::from(u16::from_le_bytes(*bytes.get(at..)?.first_chunk()?)));
    let end = last_bytes.windows(4).rposition(|bytes| bytes == b"PK\x05\x06")?;
    let size = usize::try_from(u32::from_le_bytes(*last_bytes.get(end + 12..)?.first_chunk()?)).ok()?;
    let mut entries = last_bytes.get(end.checked_sub(size)?..end)?;
    let mut names = Vec::new();
    while !entries.is_empty() {
        let name_end = 46 + number(entries, 28)?;
        names.push(entries.get(46..name_end)?);
        entries = entries.get(name_end + number(entries, 30)? + number(entries, 32)?..)?;
    }
    Some(names)
}

/// Whether the bytes start an XML document whose document type or root element is a `MusicXML` score.
fn has_a_musicxml_root(bytes: &[u8]) -> bool {
    // UTF-16 text with only ASCII markup becomes that markup once its zero bytes are gone.
    let bytes: Vec<u8> = bytes.iter().copied().filter(|byte| *byte != 0).collect();
    let marks: [&[u8]; 3] = [b"\xEF\xBB\xBF", b"\xFF\xFE", b"\xFE\xFF"];
    let marked = marks.iter().find_map(|mark| bytes.strip_prefix(*mark));
    let text = String::from_utf8_lossy(marked.unwrap_or(&bytes));
    let mut rest = text.trim_start();
    while let Some((_, after)) = rest
        .strip_prefix("<?")
        .and_then(|markup| markup.split_once("?>"))
        .or_else(|| rest.strip_prefix("<!--")?.split_once("-->"))
    {
        rest = after.trim_start();
    }
    let root = rest
        .strip_prefix("<!DOCTYPE")
        .map(str::trim_start)
        .or_else(|| rest.strip_prefix('<'));
    root.and_then(|root| {
        root.split(|next: char| next.is_whitespace() || matches!(next, '>' | '/'))
            .next()
    })
    .is_some_and(|name| matches!(name, "score-partwise" | "score-timewise"))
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
