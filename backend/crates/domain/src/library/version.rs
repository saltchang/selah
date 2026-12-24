use super::{FieldChange, LibraryError, Lyrics, Prose, Revision, ScoreFile, WorkTitle};
use crate::shared::{MusicWorkId, VersionId};

const BPMS: std::ops::RangeInclusive<u16> = 20..=400;
const BEATS: std::ops::RangeInclusive<u8> = 1..=32;
const BEAT_UNITS: [u8; 6] = [1, 2, 4, 8, 16, 32];

/// The number of a version, which no other version of the church has. It is at least 1 and fits in the database's
/// `integer`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CatalogNumber(u32);

impl CatalogNumber {
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidCatalogNumber` when the number is not from 1 to 2147483647.
    pub fn new(number: i64) -> Result<Self, LibraryError> {
        i32::try_from(number)
            .ok()
            .and_then(|number| u32::try_from(number).ok())
            .filter(|number| *number > 0)
            .map(Self)
            .ok_or(LibraryError::InvalidCatalogNumber)
    }

    #[must_use]
    pub const fn get(self) -> u32 {
        self.0
    }
}

/// How a version differs from the music work.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum VersionKind {
    Translation,
    Arrangement,
    Recording,
}

impl VersionKind {
    const ALL: [Self; 3] = [Self::Translation, Self::Arrangement, Self::Recording];

    /// The name the API and the database use.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Translation => "translation",
            Self::Arrangement => "arrangement",
            Self::Recording => "recording",
        }
    }

    #[must_use]
    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.as_str() == name)
    }
}

/// The language of the lyrics as a BCP 47 tag, such as `zh-Hant`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Language(String);

impl Language {
    /// Reads a language, an optional script and an optional region in any letter case, and keeps the usual case.
    ///
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidLanguage` when the tag has another form.
    // shortcut: no variant or extension of BCP 47, such as `sl-nedis`; accept them once a church needs one.
    pub fn parse(raw: &str) -> Result<Self, LibraryError> {
        let tag = raw.trim().to_ascii_lowercase();
        let has_only_letters = tag.bytes().all(|byte| byte == b'-' || byte.is_ascii_lowercase());
        let mut parts = tag.split('-').peekable();
        let language = parts.next_if(|part| (2..=3).contains(&part.len()));
        let script = parts.next_if(|part| part.len() == 4).map(capitalized);
        let region = parts.next_if(|part| part.len() == 2).map(str::to_ascii_uppercase);
        let is_complete = has_only_letters && parts.next().is_none();
        language
            .filter(|_| is_complete)
            .map(|language| [Some(language.to_owned()), script, region])
            .map(|parts| Self(parts.into_iter().flatten().collect::<Vec<_>>().join("-")))
            .ok_or(LibraryError::InvalidLanguage)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

fn capitalized(word: &str) -> String {
    let (first, rest) = word.split_at(1);
    first.to_ascii_uppercase() + rest
}

/// The key of a version, such as `Bb` or `F#m`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MusicalKey(String);

impl MusicalKey {
    /// Reads a note from `A` to `G`, an optional `#` or `b`, and `m` for a minor key. `♯` and `♭` are read as `#` and
    /// `b`.
    ///
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidKey` when the key has another form.
    pub fn parse(raw: &str) -> Result<Self, LibraryError> {
        let key = raw.trim().replace('♯', "#").replace('♭', "b");
        let major = key.strip_suffix('m').unwrap_or(&key);
        let note = major.strip_suffix(['#', 'b']).unwrap_or(major);
        let is_note = matches!(note.as_bytes(), [b'A'..=b'G']);
        is_note.then_some(Self(key)).ok_or(LibraryError::InvalidKey)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// The beats of a bar and the note that is one beat, such as 6/8.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TimeSignature {
    beats: u8,
    unit: u8,
}

impl TimeSignature {
    /// Reads `beats/unit`, with 1 to 32 beats and a unit of 1, 2, 4, 8, 16 or 32.
    ///
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidTimeSignature` when the time signature has another form.
    pub fn parse(raw: &str) -> Result<Self, LibraryError> {
        raw.trim()
            .split_once('/')
            .and_then(|(beats, unit)| {
                Some(Self {
                    beats: number(beats).filter(|beats| BEATS.contains(beats))?,
                    unit: number(unit).filter(|unit| BEAT_UNITS.contains(unit))?,
                })
            })
            .ok_or(LibraryError::InvalidTimeSignature)
    }
}

/// The number in digits only, without the sign or the leading zero that `u8::from_str` accepts.
fn number(digits: &str) -> Option<u8> {
    digits
        .starts_with(|first: char| ('1'..='9').contains(&first))
        .then(|| digits.parse().ok())?
}

impl std::fmt::Display for TimeSignature {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}/{}", self.beats, self.unit)
    }
}

/// The beats per minute, from 20 to 400.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Bpm(u16);

impl Bpm {
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidBpm` when the number is not from 20 to 400.
    pub fn new(bpm: i64) -> Result<Self, LibraryError> {
        u16::try_from(bpm)
            .ok()
            .filter(|bpm| BPMS.contains(bpm))
            .map(Self)
            .ok_or(LibraryError::InvalidBpm)
    }

    #[must_use]
    pub const fn get(self) -> u16 {
        self.0
    }
}

/// What an editor changes in a version.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VersionDetails {
    pub catalog_number: CatalogNumber,
    pub kind: VersionKind,
    pub language: Option<Language>,
    pub key: Option<MusicalKey>,
    pub time_signature: Option<TimeSignature>,
    pub bpm: Option<Bpm>,
    pub copyright: Option<Prose>,
    pub lyrics: Lyrics,
}

impl VersionDetails {
    /// A translation with the catalog number and without other details.
    #[must_use]
    pub fn empty(catalog_number: CatalogNumber) -> Self {
        Self {
            catalog_number,
            kind: VersionKind::Translation,
            language: None,
            key: None,
            time_signature: None,
            bpm: None,
            copyright: None,
            lyrics: Lyrics::default(),
        }
    }
}

/// A version of a music work with its score files.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Version {
    pub id: VersionId,
    pub work: MusicWorkId,
    pub revision: Revision,
    pub details: VersionDetails,
    pub score_files: Vec<ScoreFile>,
}

/// A version in the list of those that a member opened last.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RecentVersion {
    pub id: VersionId,
    pub catalog_number: CatalogNumber,
    pub kind: VersionKind,
    pub language: Option<Language>,
    pub key: Option<MusicalKey>,
    pub work: MusicWorkId,
    pub title: WorkTitle,
}

/// A change of a version. A catalog number, a kind or lyrics of `None` keeps the current one. For a new version it is
/// the change of `VersionDetails::empty`, and a catalog number of `None` lets the server pick one.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct VersionChange {
    pub catalog_number: Option<CatalogNumber>,
    pub kind: Option<VersionKind>,
    pub language: FieldChange<Language>,
    pub key: FieldChange<MusicalKey>,
    pub time_signature: FieldChange<TimeSignature>,
    pub bpm: FieldChange<Bpm>,
    pub copyright: FieldChange<Prose>,
    pub lyrics: Option<Lyrics>,
}

impl VersionChange {
    /// The details after the change.
    #[must_use]
    pub fn apply(self, current: VersionDetails) -> VersionDetails {
        VersionDetails {
            catalog_number: self.catalog_number.unwrap_or(current.catalog_number),
            kind: self.kind.unwrap_or(current.kind),
            language: self.language.apply(current.language),
            key: self.key.apply(current.key),
            time_signature: self.time_signature.apply(current.time_signature),
            bpm: self.bpm.apply(current.bpm),
            copyright: self.copyright.apply(current.copyright),
            lyrics: self.lyrics.unwrap_or(current.lyrics),
        }
    }
}

#[cfg(test)]
mod tests;
