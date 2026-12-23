use super::*;

fn section(text: &str) -> LyricSection {
    LyricSection {
        kind: SectionKind::Verse,
        label: SectionLabel::parse("V1").unwrap(),
        text: Prose::parse(text).unwrap(),
    }
}

#[test]
fn each_kind_reads_its_own_name() {
    let names = SectionKind::ALL.map(SectionKind::as_str);
    assert_eq!(names, ["verse", "chorus", "bridge", "tag", "intro"]);
    assert_eq!(names.map(SectionKind::parse), SectionKind::ALL.map(Ok));
    assert_eq!(SectionKind::parse("Verse"), Err(LibraryError::InvalidSectionKind));
}

#[test]
fn a_label_has_1_to_20_printable_characters() {
    let longest = "主".repeat(20);
    for (raw, label) in [(" V1 ", "V1"), (longest.as_str(), longest.as_str())] {
        assert_eq!(SectionLabel::parse(raw).unwrap().as_str(), label);
    }
    for invalid in ["", " ", "V\n1", &"主".repeat(21)] {
        assert_eq!(
            SectionLabel::parse(invalid),
            Err(LibraryError::InvalidSectionLabel),
            "{invalid}"
        );
    }
}

#[test]
fn lyrics_keep_the_order_of_up_to_50_sections() {
    let sections = vec![section("b"), section("a")];
    assert_eq!(Lyrics::new(sections.clone()).unwrap().sections(), sections);
    assert_eq!(Lyrics::new(Vec::new()), Ok(Lyrics::default()));
    assert!(Lyrics::new(vec![section("a"); 50]).is_ok());
    assert_eq!(Lyrics::new(vec![section("a"); 51]), Err(LibraryError::InvalidLyrics));
}

#[test]
fn the_texts_hold_up_to_10_000_characters_together() {
    let half = section(&"恩".repeat(5_000));
    assert!(Lyrics::new(vec![half.clone(), half.clone()]).is_ok());
    let over = vec![half.clone(), half, section("恩")];
    assert_eq!(Lyrics::new(over), Err(LibraryError::InvalidLyrics));
}
