use uuid::Uuid;

use super::*;

fn passage(book: &str, start: (i64, Option<i64>), end: (Option<i64>, Option<i64>)) -> Result<[u8; 4], PassageField> {
    let passage = ScripturePassage::new(ScriptureBook::parse(book).unwrap(), start, end)?;
    assert_eq!(passage.book().code(), book);
    let verse = |point: ScripturePoint| point.verse.unwrap_or(0);
    let (start, end) = (passage.start(), passage.end());
    Ok([start.chapter, verse(start), end.chapter, verse(end)])
}

#[test]
fn a_theme_name_is_trimmed_and_holds_1_to_50_characters() {
    assert_eq!(ThemeName::parse(" 恩典 ").unwrap().as_str(), "恩典");
    assert!(ThemeName::parse(&"恩".repeat(50)).is_ok());
    for invalid in ["", "  ", "a\nb", &"恩".repeat(51)] {
        assert_eq!(
            ThemeName::parse(invalid),
            Err(LibraryError::InvalidThemeName),
            "{invalid:?}"
        );
    }
}

#[test]
fn the_canon_has_1189_chapters_and_each_code_once() {
    let chapters: u32 = ScriptureBook::ALL.iter().map(|book| u32::from(book.chapters)).sum();
    assert_eq!(chapters, 1189);
    for book in ScriptureBook::ALL {
        assert_eq!(ScriptureBook::parse(book.code()), Some(book));
    }
    assert_eq!(ScriptureBook::parse("eph"), None);
}

#[test]
fn a_passage_is_a_range_of_verses_or_of_whole_chapters() {
    for (start, end, expected) in [
        ((2, None), (None, None), [2, 0, 2, 0]),
        ((2, None), (Some(3), None), [2, 0, 3, 0]),
        ((2, Some(8)), (None, None), [2, 8, 2, 8]),
        ((2, Some(8)), (Some(2), None), [2, 8, 2, 8]),
        ((2, Some(8)), (None, Some(8)), [2, 8, 2, 8]),
        ((2, Some(8)), (None, Some(9)), [2, 8, 2, 9]),
        ((2, Some(8)), (Some(3), Some(1)), [2, 8, 3, 1]),
        ((6, Some(176)), (Some(6), Some(176)), [6, 176, 6, 176]),
    ] {
        assert_eq!(passage("EPH", start, end), Ok(expected), "{start:?} {end:?}");
    }
}

#[test]
fn an_invalid_passage_names_the_first_field_that_breaks_a_rule() {
    use PassageField::{EndChapter, EndVerse, StartChapter, StartVerse};
    for (start, end, expected) in [
        ((0, None), (None, None), StartChapter),
        ((7, None), (None, None), StartChapter),
        ((-1, None), (None, None), StartChapter),
        ((2, Some(0)), (None, None), StartVerse),
        ((2, Some(177)), (None, None), StartVerse),
        ((2, None), (None, Some(5)), StartVerse),
        ((2, None), (Some(1), None), EndChapter),
        ((2, None), (Some(7), None), EndChapter),
        ((2, Some(8)), (Some(1), Some(9)), EndChapter),
        ((2, Some(8)), (None, Some(7)), EndVerse),
        ((2, Some(8)), (None, Some(177)), EndVerse),
        ((2, Some(8)), (Some(3), None), EndVerse),
    ] {
        assert_eq!(passage("EPH", start, end), Err(expected), "{start:?} {end:?}");
    }
}

#[test]
fn a_work_is_related_to_another_work_only() {
    let [one, two] = [1, 2].map(|n| MusicWorkId::new(Uuid::from_u128(n)));
    let pair = RelatedPair::new(one, two).unwrap();
    assert_eq!((pair.work(), pair.other()), (one, two));
    assert_eq!(RelatedPair::new(one, one), Err(LibraryError::RelatedToItself));
}
