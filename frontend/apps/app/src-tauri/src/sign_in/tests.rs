use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use sha2::{Digest, Sha256};
use url::Url;

use super::begin;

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
    let (pending, page) = begin(&server(), [1; 32], [2; 16]);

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
    let (pending, _) = begin(&server(), [1; 32], [2; 16]);

    assert_eq!(pending.verifier(), URL_SAFE_NO_PAD.encode([1; 32]));
    assert_eq!(pending.verifier().len(), 43);
}

#[test]
fn reads_the_code_of_a_deep_link_that_answers_the_sign_in() {
    let (pending, page) = begin(&server(), [1; 32], [2; 16]);
    let state = fragment_value(&page, "state");
    let link = Url::parse(&format!("selah://app-sign-in?code=c1&state={state}")).unwrap();

    assert_eq!(pending.code_in(&link), Some("c1".to_owned()));
}

#[test]
fn ignores_a_deep_link_with_another_state() {
    let (pending, _) = begin(&server(), [1; 32], [2; 16]);
    let link = Url::parse("selah://app-sign-in?code=c1&state=other").unwrap();

    assert_eq!(pending.code_in(&link), None);
}

#[test]
fn ignores_a_link_with_another_scheme_or_host() {
    let (pending, page) = begin(&server(), [1; 32], [2; 16]);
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
    let (pending, page) = begin(&server(), [1; 32], [2; 16]);
    let state = fragment_value(&page, "state");
    let link = Url::parse(&format!("selah://app-sign-in?state={state}")).unwrap();

    assert_eq!(pending.code_in(&link), None);
}
