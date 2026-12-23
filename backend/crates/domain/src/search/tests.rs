use super::*;

#[test]
fn a_search_text_is_trimmed() {
    let text = SearchText::parse("  奇異 恩典\u{3000}").unwrap();
    assert_eq!(text.as_str(), "奇異 恩典");
}

#[test]
fn a_search_text_holds_1_to_200_characters() {
    let is_valid = |raw: &str| SearchText::parse(raw).is_ok();
    assert_eq!(
        ["", "  ", "恩", &"恩".repeat(200), &"恩".repeat(201)].map(is_valid),
        [false, false, true, true, false]
    );
}

#[test]
fn a_search_text_keeps_symbols_and_refuses_control_characters() {
    let symbols = r#"100%_'"\"#;
    assert_eq!(SearchText::parse(symbols).unwrap().as_str(), symbols);
    assert_eq!(SearchText::parse("a\0b"), Err(InvalidSearchText));
    assert_eq!(SearchText::parse("a\nb"), Err(InvalidSearchText));
}
