use super::{Outdated, framed, is_api, lacks_app_sign_in, origin_of, outdated, passes_on};
use ureq::http::StatusCode;

#[test]
fn keeps_only_the_origin_of_a_server_url() {
    let origin = origin_of(" https://selah.example.org/some/page?x=1#y ").unwrap();

    assert_eq!(origin.as_str(), "https://selah.example.org/");
}

#[test]
fn keeps_the_port_of_a_server_url() {
    let origin = origin_of("http://127.0.0.1:8080").unwrap();

    assert_eq!(origin.as_str(), "http://127.0.0.1:8080/");
}

#[test]
fn accepts_http_only_for_a_server_on_this_device() {
    for typed in ["http://localhost:8080", "http://127.0.0.1:8080", "http://[::1]:8080"] {
        assert!(origin_of(typed).is_some(), "{typed}");
    }
}

#[test]
fn refuses_a_server_url_that_is_not_http_or_https() {
    for typed in [
        "selah.example.org",
        "ftp://selah.example.org",
        "file:///etc/passwd",
        "selah://app-sign-in",
        "http://selah.example.org",
        "http://192.168.1.10:8080",
    ] {
        assert_eq!(origin_of(typed), None, "{typed}");
    }
}

#[test]
fn supports_the_oldest_supported_server_release_and_newer_ones_of_its_major_version() {
    for release in ["0.1.0", "0.1.1", "0.9.0"] {
        assert_eq!(outdated(release), None, "{release}");
    }
}

#[test]
fn needs_a_server_upgrade_for_an_older_server_release_or_an_unreadable_one() {
    for release in ["0.0.9", "", "latest"] {
        assert_eq!(outdated(release), Some(Outdated::Server), "{release}");
    }
}

#[test]
fn needs_an_app_update_for_a_server_release_of_a_newer_major_version() {
    for release in ["1.0.0", "2.3.4"] {
        assert_eq!(outdated(release), Some(Outdated::App), "{release}");
    }
}

#[test]
fn frames_the_head_length_the_head_and_the_body() {
    let framed = framed(b"{}", &[7, 8, 9]).unwrap();

    assert_eq!(framed, [0, 0, 0, 2, b'{', b'}', 7, 8, 9]);
}

#[test]
fn sends_only_api_requests() {
    assert!(is_api("/api/v1/music-works?cursor=abc"));
    for path in [
        "/",
        "/app-sign-in",
        "/api/v2/music-works",
        "/api/v1/../health/live",
        "/api/v1/%2e%2e/%2E%2E/health/live",
        "/api/v1/.%2e/.%2e/health/live",
        "//elsewhere/api/v1/",
    ] {
        assert!(!is_api(path), "{path}");
    }
}

#[test]
fn passes_on_the_request_headers_of_the_api_but_no_credentials() {
    for header in ["Content-Type", "If-Match", "Idempotency-Key", "accept"] {
        assert!(passes_on(header), "{header}");
    }
    for header in ["Authorization", "Cookie", "Host", "Origin"] {
        assert!(!passes_on(header), "{header}");
    }
}

#[test]
fn finds_no_app_sign_in_on_a_server_that_does_not_know_the_operation() {
    assert!(lacks_app_sign_in(StatusCode::NOT_FOUND));
    for status in [
        StatusCode::BAD_REQUEST,
        StatusCode::UNPROCESSABLE_ENTITY,
        StatusCode::TOO_MANY_REQUESTS,
    ] {
        assert!(!lacks_app_sign_in(status), "{status}");
    }
}
