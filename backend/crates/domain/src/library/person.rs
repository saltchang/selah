use uuid::Uuid;

use super::{CatalogNumber, Language, LibraryError, Revision, VersionKind, WorkTitle};
use crate::shared::{MusicWorkId, PersonId, VersionId, is_printable, text};

const NAME_MAX_CHARS: usize = 200;

/// The name of a person. Two people can have the same name.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PersonName(String);

impl PersonName {
    /// Trims the name, which must then hold 1 to 200 characters and no control character.
    ///
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidName` when the trimmed name breaks that rule.
    pub fn parse(raw: &str) -> Result<Self, LibraryError> {
        text(raw, NAME_MAX_CHARS, is_printable)
            .map(Self)
            .ok_or(LibraryError::InvalidName)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// Someone whom music works and versions credit.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Person {
    pub id: PersonId,
    pub name: PersonName,
    pub revision: Revision,
}

/// What a person did for a music work or a version. Lists of credits have the roles in this order.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum CreditRole {
    Lyricist,
    Composer,
    Translator,
    Arranger,
}

impl CreditRole {
    pub const ALL: [Self; 4] = [Self::Lyricist, Self::Composer, Self::Translator, Self::Arranger];

    /// The name the API and the database use.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Lyricist => "lyricist",
            Self::Composer => "composer",
            Self::Translator => "translator",
            Self::Arranger => "arranger",
        }
    }

    #[must_use]
    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|role| role.as_str() == name)
    }
}

/// What credits a person.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CreditTarget {
    MusicWork(MusicWorkId),
    Version(VersionId),
}

impl CreditTarget {
    /// The role with the name, when the target has such credits: a music work has lyricists and composers, and a
    /// version has translators and arrangers.
    #[must_use]
    pub fn role(self, name: &str) -> Option<CreditRole> {
        CreditRole::parse(name).filter(|role| {
            let is_of_work = matches!(role, CreditRole::Lyricist | CreditRole::Composer);
            is_of_work == matches!(self, Self::MusicWork(_))
        })
    }

    #[must_use]
    pub const fn as_uuid(self) -> Uuid {
        match self {
            Self::MusicWork(id) => id.as_uuid(),
            Self::Version(id) => id.as_uuid(),
        }
    }
}

/// A person whom a music work or a version credits.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Credit {
    pub role: CreditRole,
    pub person: Person,
}

/// The place of a credit in the list of a person's credits.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct PersonCreditKey {
    pub role: CreditRole,
    /// The ID of the version, or of the music work when the music work itself credits the person.
    pub target: Uuid,
}

/// What credits a person, seen from the person.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PersonCredit {
    pub role: CreditRole,
    pub work: MusicWorkId,
    pub title: WorkTitle,
    /// `None` when the music work itself credits the person.
    pub version: Option<CreditedVersion>,
}

impl PersonCredit {
    #[must_use]
    pub fn key(&self) -> PersonCreditKey {
        PersonCreditKey {
            role: self.role,
            target: self
                .version
                .as_ref()
                .map_or(self.work.as_uuid(), |version| version.id.as_uuid()),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CreditedVersion {
    pub id: VersionId,
    pub catalog_number: CatalogNumber,
    pub kind: VersionKind,
    pub language: Option<Language>,
}

#[cfg(test)]
mod tests;
