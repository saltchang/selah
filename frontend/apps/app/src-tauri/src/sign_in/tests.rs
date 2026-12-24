use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use sha2::{Digest, Sha256};
use url::Url;

use super::{PendingSignIn, begin};

fn server() -> Url {
    Url::parse("https://selah.example.org").unwrap()
}

fn fragment_value(page: &Url, name: &str) -> String {
    let fragment = page.fragment().unwrap();
    let pairs = url::form_urlencoded::parse(fragment.as_bytes());
    pairs.into_iter().find(|(key, _)| key == name).unwrap().1.into_owned()
}

#[test]
fn opens_the_app_sign_in_page_of_the_server_with_the_challenge_and_state_in_the_fragment() {
    let (pending, page) = begin(&server(), [1; 32], [2; 16], 1_000, false);

    assert_eq!(page.path(), "/app-sign-in");
    assert_eq!(page.host_str(), Some("selah.example.org"));
    assert_eq!(page.query(), None);
    assert_eq!(
        fragment_value(&page, "code_challenge"),
        URL_SAFE_NO_PAD.encode(Sha256::digest(pending.verifier()))
    );
    assert_eq!(fragment_value(&page, "state"), URL_SAFE_NO_PAD.encode([2; 16]));
}

#[test]
fn makes_a_verifier_of_43_base64url_characters() {
    let (pending, _) = begin(&server(), [1; 32], [2; 16], 1_000, false);

    assert_eq!(pending.verifier(), URL_SAFE_NO_PAD.encode([1; 32]));
    assert_eq!(pending.verifier().len(), 43);
}

#[test]
fn reads_the_code_of_a_deep_link_that_answers_the_sign_in() {
    let (pending, page) = begin(&server(), [1; 32], [2; 16], 1_000, false);
    let state = fragment_value(&page, "state");
    let link = Url::parse(&format!("selah://app-sign-in?code=c1&state={state}")).unwrap();

    assert_eq!(pending.code_in(&link), Some("c1".to_owned()));
}

#[test]
fn ignores_a_deep_link_with_another_state() {
    let (pending, _) = begin(&server(), [1; 32], [2; 16], 1_000, false);
    let link = Url::parse("selah://app-sign-in?code=c1&state=other").unwrap();

    assert_eq!(pending.code_in(&link), None);
}

#[test]
fn ignores_a_link_with_another_scheme_or_host() {
    let (pending, page) = begin(&server(), [1; 32], [2; 16], 1_000, false);
    let state = fragment_value(&page, "state");

    for link in [
        format!("https://app-sign-in?code=c1&state={state}"),
        format!("selah://elsewhere?code=c1&state={state}"),
    ] {
        assert_eq!(pending.code_in(&Url::parse(&link).unwrap()), None);
    }
}

#[test]
fn ignores_a_deep_link_without_a_code() {
    let (pending, page) = begin(&server(), [1; 32], [2; 16], 1_000, false);
    let state = fragment_value(&page, "state");
    let link = Url::parse(&format!("selah://app-sign-in?state={state}")).unwrap();

    assert_eq!(pending.code_in(&link), None);
}

#[test]
fn keeps_a_pending_sign_in_through_the_secure_storage_for_15_minutes() {
    let (pending, page) = begin(&server(), [1; 32], [2; 16], 1_000, false);
    let stored = pending.stored().unwrap();
    let state = fragment_value(&page, "state");
    let link = Url::parse(&format!("selah://app-sign-in?code=c1&state={state}")).unwrap();

    let kept = PendingSignIn::from_stored(&stored, 1_000 + 15 * 60 - 1).unwrap();

    assert_eq!(kept.verifier(), pending.verifier());
    assert_eq!(kept.code_in(&link), Some("c1".to_owned()));
}

#[test]
fn drops_a_pending_sign_in_that_is_15_minutes_old_or_from_a_later_clock() {
    let (pending, _) = begin(&server(), [1; 32], [2; 16], 1_000, false);
    let stored = pending.stored().unwrap();

    for now in [1_000 + 15 * 60, 999] {
        assert!(PendingSignIn::from_stored(&stored, now).is_none(), "{now}");
    }
}

#[test]
fn drops_a_stored_value_that_is_not_a_pending_sign_in() {
    for stored in ["", "{}", "token"] {
        assert!(PendingSignIn::from_stored(stored, 1_000).is_none(), "{stored}");
    }
}

#[test]
fn asks_the_page_to_verify_the_member_again_and_remembers_it_through_the_secure_storage() {
    let (sign_in, sign_in_page) = begin(&server(), [1; 32], [2; 16], 1_000, false);
    let (pending, page) = begin(&server(), [1; 32], [2; 16], 1_000, true);
    let kept = PendingSignIn::from_stored(&pending.stored().unwrap(), 1_000).unwrap();

    assert_eq!(fragment_value(&page, "reauthenticate"), "");
    assert!(kept.reauthenticates());
    assert!(!sign_in_page.fragment().unwrap().contains("reauthenticate"));
    assert!(!sign_in.reauthenticates());
}

#[test]
fn reads_a_pending_sign_in_that_an_older_app_stored() {
    let stored = r#"{"verifier":"v","state":"s","started_at":1000}"#;

    assert!(!PendingSignIn::from_stored(stored, 1_000).unwrap().reauthenticates());
}
