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
