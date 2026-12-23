use super::LibraryError;
use crate::shared::{MusicWorkId, ScriptureReferenceId, ThemeId, is_printable, text};

const THEME_NAME_MAX_CHARS: usize = 50;
/// The verses of Psalm 119, the longest chapter.
// shortcut: one limit for every chapter, because translations number the verses of a chapter differently; store the
// verses of each chapter once selah knows which translation a church reads.
const VERSES: std::ops::RangeInclusive<u8> = 1..=176;

/// The name of a theme, such as `Grace`. Two names that differ only in letter case name the same theme.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ThemeName(String);

impl ThemeName {
    /// Trims the name, which must then hold 1 to 50 characters and no control character.
    ///
    /// # Errors
    ///
    /// Returns `LibraryError::InvalidThemeName` when the trimmed name breaks that rule.
    pub fn parse(raw: &str) -> Result<Self, LibraryError> {
        text(raw, THEME_NAME_MAX_CHARS, is_printable)
            .map(Self)
            .ok_or(LibraryError::InvalidThemeName)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// What a music work is about.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Theme {
    pub id: ThemeId,
    pub name: ThemeName,
}

/// A book of the Bible, with the number of its chapters.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ScriptureBook {
    code: &'static str,
    chapters: u8,
}

const fn book(code: &'static str, chapters: u8) -> ScriptureBook {
    ScriptureBook { code, chapters }
}

impl ScriptureBook {
    /// The 66 books of the Protestant canon in its order.
    pub const ALL: [Self; 66] = [
        book("GEN", 50),
        book("EXO", 40),
        book("LEV", 27),
        book("NUM", 36),
        book("DEU", 34),
        book("JOS", 24),
        book("JDG", 21),
        book("RUT", 4),
        book("1SA", 31),
        book("2SA", 24),
        book("1KI", 22),
        book("2KI", 25),
        book("1CH", 29),
        book("2CH", 36),
        book("EZR", 10),
        book("NEH", 13),
        book("EST", 10),
        book("JOB", 42),
        book("PSA", 150),
        book("PRO", 31),
        book("ECC", 12),
        book("SNG", 8),
        book("ISA", 66),
        book("JER", 52),
        book("LAM", 5),
        book("EZK", 48),
        book("DAN", 12),
        book("HOS", 14),
        book("JOL", 3),
        book("AMO", 9),
        book("OBA", 1),
        book("JON", 4),
        book("MIC", 7),
        book("NAM", 3),
        book("HAB", 3),
        book("ZEP", 3),
        book("HAG", 2),
        book("ZEC", 14),
        book("MAL", 4),
        book("MAT", 28),
        book("MRK", 16),
        book("LUK", 24),
        book("JHN", 21),
        book("ACT", 28),
        book("ROM", 16),
        book("1CO", 16),
        book("2CO", 13),
        book("GAL", 6),
        book("EPH", 6),
        book("PHP", 4),
        book("COL", 4),
        book("1TH", 5),
        book("2TH", 3),
        book("1TI", 6),
        book("2TI", 4),
        book("TIT", 3),
        book("PHM", 1),
        book("HEB", 13),
        book("JAS", 5),
        book("1PE", 5),
        book("2PE", 3),
        book("1JN", 5),
        book("2JN", 1),
        book("3JN", 1),
        book("JUD", 1),
        book("REV", 22),
    ];

    /// The book with the USFM code, such as `EPH`.
    #[must_use]
    pub fn parse(code: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|book| book.code == code)
    }

    #[must_use]
    pub const fn code(self) -> &'static str {
        self.code
    }
}

/// One end of a passage. Without a verse, it is the whole chapter.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct ScripturePoint {
    pub chapter: u8,
    pub verse: Option<u8>,
}

/// The first field of a passage that breaks a rule.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PassageField {
    StartChapter,
    StartVerse,
    EndChapter,
    EndVerse,
}

/// A range of one book. Both ends have a verse or neither has one, and the end is not before the start.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ScripturePassage {
    book: ScriptureBook,
    start: ScripturePoint,
    end: ScripturePoint,
}

impl ScripturePassage {
    /// Each end is its chapter and its verse. Without an end chapter, the passage ends in the start chapter. Without
    /// an end verse, a passage in one chapter ends at the start verse.
    ///
    /// # Errors
    ///
    /// Returns the first field that does not exist in the book, is before the start, or lacks the verse that the other
    /// end has.
    pub fn new(
        book: ScriptureBook,
        (start_chapter, start_verse): (i64, Option<i64>),
        (end_chapter, end_verse): (Option<i64>, Option<i64>),
    ) -> Result<Self, PassageField> {
        let chapter = |number: i64| u8::try_from(number).ok().filter(|n| (1..=book.chapters).contains(n));
        let verse = |number: Option<i64>, field| {
            number
                .map(|number| u8::try_from(number).ok().filter(|n| VERSES.contains(n)).ok_or(field))
                .transpose()
        };
        let start = ScripturePoint {
            chapter: chapter(start_chapter).ok_or(PassageField::StartChapter)?,
            verse: verse(start_verse, PassageField::StartVerse)?,
        };
        let end_chapter = chapter(end_chapter.unwrap_or(start_chapter))
            .filter(|end| *end >= start.chapter)
            .ok_or(PassageField::EndChapter)?;
        let default_verse = start.verse.filter(|_| end_chapter == start.chapter);
        let end = ScripturePoint {
            chapter: end_chapter,
            verse: verse(end_verse, PassageField::EndVerse)?.or(default_verse),
        };
        match (start.verse, end.verse) {
            (None, Some(_)) => Err(PassageField::StartVerse),
            (Some(_), None) => Err(PassageField::EndVerse),
            _ if end < start => Err(PassageField::EndVerse),
            _ => Ok(Self { book, start, end }),
        }
    }

    #[must_use]
    pub const fn book(self) -> ScriptureBook {
        self.book
    }

    #[must_use]
    pub const fn start(self) -> ScripturePoint {
        self.start
    }

    #[must_use]
    pub const fn end(self) -> ScripturePoint {
        self.end
    }
}

/// A passage that a music work refers to.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ScriptureReference {
    pub id: ScriptureReferenceId,
    pub passage: ScripturePassage,
}

/// Two music works to relate to each other.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RelatedPair {
    work: MusicWorkId,
    other: MusicWorkId,
}

impl RelatedPair {
    /// # Errors
    ///
    /// Returns `LibraryError::RelatedToItself` when both IDs are the same.
    pub fn new(work: MusicWorkId, other: MusicWorkId) -> Result<Self, LibraryError> {
        (work != other)
            .then_some(Self { work, other })
            .ok_or(LibraryError::RelatedToItself)
    }

    /// The work that the member edits.
    #[must_use]
    pub const fn work(self) -> MusicWorkId {
        self.work
    }

    #[must_use]
    pub const fn other(self) -> MusicWorkId {
        self.other
    }
}

/// What a music work shows of a work that is related to it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RelatedWork {
    pub id: MusicWorkId,
    pub title: String,
    pub subtitle: Option<String>,
}

#[cfg(test)]
mod tests;
