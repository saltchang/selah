//! Domain layer: entities and rules. It depends on no framework, database or I/O crate.

use uuid::Uuid;

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum DomainError {
    #[error("the title must have 1 to {max} characters")]
    InvalidTitle { max: usize },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SongTitle(String);

impl SongTitle {
    pub const MAX_CHARS: usize = 200;

    pub fn parse(raw: &str) -> Result<Self, DomainError> {
        let trimmed = raw.trim();
        let length = trimmed.chars().count();
        (1..=Self::MAX_CHARS)
            .contains(&length)
            .then(|| Self(trimmed.to_owned()))
            .ok_or(DomainError::InvalidTitle { max: Self::MAX_CHARS })
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Song {
    pub id: Uuid,
    pub title: SongTitle,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn title_rejects_blank_and_too_long_values() {
        assert!(SongTitle::parse("  ").is_err());
        assert!(SongTitle::parse(&"恩".repeat(201)).is_err());
        assert_eq!(SongTitle::parse(" 奇異恩典 ").unwrap().as_str(), "奇異恩典");
    }
}
