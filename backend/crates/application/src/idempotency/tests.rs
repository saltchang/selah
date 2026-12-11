use super::*;

#[test]
fn a_key_holds_1_to_255_visible_ascii_characters() {
    for raw in ["k", "0f6c2b1e-7a0d-4c55-9d1e-2b8d0f6e7a11", &"k".repeat(255)] {
        assert_eq!(
            IdempotencyKey::parse(raw).map(|key| key.as_str().to_owned()),
            Some(raw.to_owned())
        );
    }
}

#[test]
fn a_key_rejects_an_empty_or_longer_value() {
    for raw in ["", &"k".repeat(256)] {
        assert_eq!(IdempotencyKey::parse(raw), None, "{raw}");
    }
}

#[test]
fn a_key_rejects_a_space_or_a_non_ascii_character() {
    for raw in ["a key", "鍵", "k\u{7f}"] {
        assert_eq!(IdempotencyKey::parse(raw), None, "{raw:?}");
    }
}
