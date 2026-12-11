use crate::shared::{MusicWorkId, ScoreFileId, VersionId};

const TITLE_MAX_CHARS: usize = 200;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LibraryError {
    InvalidTitle,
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
        let title = raw.trim();
        let length = title.chars().count();
        if length == 0 || length > TITLE_MAX_CHARS || title.chars().any(char::is_control) {
            return Err(LibraryError::InvalidTitle);
        }
        Ok(Self(title.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// The number of a music work's state. Each change adds 1, so a client that sends an older revision has not seen
/// the latest change.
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

/// A version of a music work with its score files.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VersionSummary {
    pub id: VersionId,
    pub catalog_number: u32,
    pub score_files: Vec<ScoreFile>,
}

#[cfg(test)]
mod tests;
