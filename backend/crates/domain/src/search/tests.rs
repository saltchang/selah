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

fn text() -> Option<SearchText> {
    SearchText::parse("恩典").ok()
}

fn in_d() -> SearchFilters {
    SearchFilters {
        keys: vec!["D".to_owned()],
        ..SearchFilters::default()
    }
}

fn with_grace() -> SearchFilters {
    SearchFilters {
        themes: vec!["Grace".to_owned()],
        ..SearchFilters::default()
    }
}

#[test]
fn a_search_needs_a_text_or_a_filter() {
    let none = SearchFilters::default;
    let refused = Err(InvalidSearch::Empty);
    assert_eq!(SearchQuery::new(None, None, none()), refused);
    assert_eq!(SearchQuery::new(None, Some(ResultType::Work), none()), refused);
    assert!(SearchQuery::new(text(), None, none()).is_ok());
    assert!(SearchQuery::new(None, None, in_d()).is_ok());
    assert!(SearchQuery::new(None, None, with_grace()).is_ok());
}

#[test]
fn the_most_beats_are_not_fewer_than_the_least() {
    let between = |min_bpm, max_bpm| {
        let filters = SearchFilters {
            min_bpm,
            max_bpm,
            ..SearchFilters::default()
        };
        SearchQuery::new(None, None, filters).map(|_| ())
    };
    assert_eq!(between(Some(90), Some(60)), Err(InvalidSearch::BpmOrder));
    for (min, max) in [(Some(60), Some(60)), (Some(60), None), (None, Some(60))] {
        assert_eq!(between(min, max), Ok(()));
    }
}

#[test]
fn only_a_theme_is_no_condition_on_a_version() {
    assert!(!SearchFilters::default().narrows_versions());
    assert!(!with_grace().narrows_versions());
    assert!(in_d().narrows_versions());
}

#[test]
fn a_result_type_has_the_name_of_the_api() {
    let parsed = ["work", "person", "theme", "lyrics", "Work", ""].map(ResultType::parse);
    let types = [
        ResultType::Work,
        ResultType::Person,
        ResultType::Theme,
        ResultType::Lyrics,
    ];
    assert_eq!(parsed[..4], types.map(Some));
    assert_eq!(parsed[4..], [None, None]);
}

#[test]
fn a_type_leaves_the_other_types_out() {
    let types = [ResultType::Person, ResultType::Theme];
    let named = |only, filters| {
        let query = SearchQuery::new(text(), only, filters).unwrap();
        types.map(|kind| query.text_for(kind).is_some())
    };
    assert_eq!(named(None, SearchFilters::default()), [true, true]);
    assert_eq!(named(Some(ResultType::Person), SearchFilters::default()), [true, false]);
    assert_eq!(named(Some(ResultType::Theme), SearchFilters::default()), [false, true]);
    assert_eq!(named(Some(ResultType::Work), SearchFilters::default()), [false, false]);
    assert_eq!(named(None, in_d()), [false, false]);
    assert_eq!(named(None, with_grace()), [false, false]);
}

#[test]
fn works_are_absent_from_the_results_of_people_and_themes() {
    let has_works = |only| {
        SearchQuery::new(text(), only, SearchFilters::default())
            .unwrap()
            .has_works()
    };
    assert!(
        [None, Some(ResultType::Work), Some(ResultType::Lyrics)]
            .into_iter()
            .all(has_works)
    );
    assert!(
        ![Some(ResultType::Person), Some(ResultType::Theme)]
            .into_iter()
            .any(has_works)
    );
}

#[test]
fn a_search_for_works_has_their_type_and_no_filters() {
    let text = SearchText::parse("grace").unwrap();
    assert_eq!(
        SearchQuery::new(Some(text.clone()), Some(ResultType::Work), SearchFilters::default()),
        Ok(SearchQuery::for_works(text))
    );
}
