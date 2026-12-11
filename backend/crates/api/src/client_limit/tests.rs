use axum::http::HeaderValue;

use super::*;

const PROXY: IpAddr = IpAddr::V4(Ipv4Addr::new(172, 31, 81, 2));
const CLIENT: IpAddr = IpAddr::V4(Ipv4Addr::new(198, 51, 100, 7));

fn forwarded(values: &[&str]) -> HeaderMap {
    let mut headers = HeaderMap::new();
    for value in values {
        headers.append(FORWARDED_FOR, HeaderValue::from_str(value).unwrap());
    }
    headers
}

#[test]
fn a_client_that_is_no_trusted_proxy_is_its_peer_address_whatever_it_forwards() {
    let headers = forwarded(&["203.0.113.9"]);
    assert_eq!(client_address(CLIENT, &headers, &[]), CLIENT);
    assert_eq!(client_address(CLIENT, &headers, &[PROXY]), CLIENT);
}

#[test]
fn behind_a_trusted_proxy_the_client_is_the_address_the_proxy_added_last() {
    let spoofed_then_added = forwarded(&["203.0.113.9, 198.51.100.7"]);
    assert_eq!(client_address(PROXY, &spoofed_then_added, &[PROXY]), CLIENT);
    let in_two_headers = forwarded(&["203.0.113.9", "198.51.100.7"]);
    assert_eq!(client_address(PROXY, &in_two_headers, &[PROXY]), CLIENT);
    let mapped = forwarded(&["::ffff:198.51.100.7"]);
    assert_eq!(client_address(PROXY, &mapped, &[PROXY]), CLIENT);
}

#[test]
fn a_trusted_proxy_without_a_valid_forwarded_address_is_the_client() {
    for headers in [forwarded(&[]), forwarded(&["unknown"])] {
        assert_eq!(client_address(PROXY, &headers, &[PROXY]), PROXY);
    }
}

#[test]
fn the_limit_counts_an_ipv6_client_by_its_64_network() {
    let one = |address: &str| counted(address.parse().unwrap());
    assert_eq!(one("2001:db8:1:2:aaaa::1"), one("2001:db8:1:2:bbbb::2"));
    assert_ne!(one("2001:db8:1:2::1"), one("2001:db8:1:3::1"));
    assert_eq!(counted(CLIENT), CLIENT);
}
