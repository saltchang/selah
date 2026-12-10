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
