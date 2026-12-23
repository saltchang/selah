use super::*;

#[test]
fn a_title_is_trimmed() {
    assert_eq!(
        WorkTitle::parse("  奇異恩典 ").map(|title| title.as_str().to_owned()),
        Ok("奇異恩典".to_owned())
    );
}

#[test]
fn a_title_may_hold_200_characters() {
    assert!(WorkTitle::parse(&"恩".repeat(200)).is_ok());
}

#[test]
fn a_title_rejects_201_characters() {
    assert_eq!(WorkTitle::parse(&"恩".repeat(201)), Err(LibraryError::InvalidTitle));
}

#[test]
fn a_title_rejects_only_whitespace() {
    assert_eq!(WorkTitle::parse(" \t "), Err(LibraryError::InvalidTitle));
}

#[test]
fn a_title_rejects_a_control_character() {
    assert_eq!(WorkTitle::parse("Amazing\u{0}Grace"), Err(LibraryError::InvalidTitle));
}

#[test]
fn a_subtitle_holds_1_to_200_characters_on_one_line() {
    assert_eq!(Subtitle::parse(" 副標題 ").unwrap().as_str(), "副標題");
    assert!(Subtitle::parse(&"恩".repeat(200)).is_ok());
    for invalid in ["", " ", "a\nb", &"恩".repeat(201)] {
        assert_eq!(Subtitle::parse(invalid), Err(LibraryError::InvalidSubtitle));
    }
}

#[test]
fn a_year_is_from_1_to_9999() {
    assert_eq!(
        [1, 1779, 9999].map(|year| Year::new(year).map(Year::get)),
        [Ok(1), Ok(1779), Ok(9999)]
    );
    for invalid in [i64::MIN, -1, 0, 10_000, 65_537, i64::MAX] {
        assert_eq!(Year::new(invalid), Err(LibraryError::InvalidYear));
    }
}

#[test]
fn prose_keeps_its_paragraphs_and_tags() {
    let prose = Prose::parse(" <b>One</b>\r\n\r\nTwo\n").unwrap();
    assert_eq!(prose.as_str(), "<b>One</b>\n\nTwo");
}

#[test]
fn prose_holds_1_to_10000_characters_without_control_characters() {
    assert!(Prose::parse(&"恩".repeat(10_000)).is_ok());
    for invalid in ["", "\n", "a\u{0}b", "a\rb", &"恩".repeat(10_001)] {
        assert_eq!(Prose::parse(invalid), Err(LibraryError::InvalidProse));
    }
}

fn work() -> MusicWork {
    MusicWork {
        summary: MusicWorkSummary {
            id: MusicWorkId::new(uuid::Uuid::nil()),
            title: WorkTitle::parse("One").unwrap(),
            version_count: 1,
            revision: Revision(1),
        },
        details: WorkDetails {
            subtitle: Subtitle::parse("Subtitle").ok(),
            year: Year::new(1779).ok(),
            background: Prose::parse("Background").ok(),
            interpretation: None,
        },
    }
}

#[test]
fn an_empty_change_keeps_every_field() {
    let kept = WorkChange::default().apply(work());
    assert_eq!(kept, (work().summary.title, work().details));
}

#[test]
fn a_change_sets_and_clears_only_its_fields() {
    let title = WorkTitle::parse("Two").unwrap();
    let interpretation = Prose::parse("Interpretation").unwrap();
    let change = WorkChange {
        title: Some(title.clone()),
        subtitle: FieldChange::Clear,
        interpretation: FieldChange::Set(interpretation.clone()),
        ..WorkChange::default()
    };
    let details = WorkDetails {
        subtitle: None,
        interpretation: Some(interpretation),
        ..work().details
    };
    assert_eq!(change.apply(work()), (title, details));
}

#[test]
fn each_score_type_parses_from_its_name() {
    for kind in ScoreType::ALL {
        assert_eq!(ScoreType::parse(kind.as_str()), Some(kind));
    }
    assert_eq!(ScoreType::parse("lyrics"), None);
}

#[test]
fn a_file_that_starts_with_the_pdf_signature_is_a_pdf() {
    assert_eq!(ScoreFormat::detect(b"%PDF-1.7\n"), Some(ScoreFormat::Pdf));
    assert_eq!(ScoreFormat::parse(ScoreFormat::Pdf.as_str()), Some(ScoreFormat::Pdf));
}

#[test]
fn a_file_with_another_start_has_no_format() {
    assert_eq!(ScoreFormat::detect(b"PK\x03\x04"), None);
    assert_eq!(ScoreFormat::detect(b" %PDF-"), None);
    assert_eq!(ScoreFormat::parse("midi"), None);
}

#[test]
fn a_content_hash_prints_as_lowercase_hex() {
    let mut bytes = [0; 32];
    bytes[0] = 0xab;
    bytes[31] = 0x01;
    let hash = ContentHash(bytes);
    assert_eq!(hash.to_hex(), format!("ab{}01", "00".repeat(30)));
    assert_eq!(format!("{hash:?}"), hash.to_hex());
}
