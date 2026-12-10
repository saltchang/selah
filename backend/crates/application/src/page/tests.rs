use super::*;

#[test]
fn a_limit_is_1_to_50() {
    assert_eq!(
        [0, 1, 50, 51, 256].map(|value| Limit::new(value).map(Limit::get)),
        [None, Some(1), Some(50), None, None]
    );
}

#[test]
fn a_full_lookahead_means_another_page() {
    let limit = Limit::new(2).unwrap();
    assert_eq!(
        Page::from_lookahead(vec![1, 2, 3], limit),
        Page {
            items: vec![1, 2],
            has_more: true
        }
    );
}

#[test]
fn a_short_lookahead_is_the_last_page() {
    let limit = Limit::new(2).unwrap();
    assert_eq!(
        Page::from_lookahead(vec![1, 2], limit),
        Page {
            items: vec![1, 2],
            has_more: false
        }
    );
}
