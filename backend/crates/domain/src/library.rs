use crate::shared::MusicWorkId;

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

#[cfg(test)]
mod tests;
