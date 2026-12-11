use semver::Version;
use ureq::http::StatusCode;
use url::{Host, Url};

/// The oldest server release that the App supports, up to the next major version
/// (docs/architecture/architecture.md#版本策略 rule 6). A server sends `Selah-Version` only from the release that adds
/// the App sign-in, and the App finds an older server by `lacks_app_sign_in` instead.
// shortcut: the App does not know when a server release came out, so it does not drop releases older than 12 months;
// add their release dates once the first server release exists.
const OLDEST_SUPPORTED_SERVER: Version = Version::new(0, 1, 0);

/// The origin of the server URL that the member types, such as `https://selah.example.org`. Only a server on this
/// device may use `http`, so the token never travels in cleartext over a network.
pub fn origin_of(typed: &str) -> Option<Url> {
    let url = Url::parse(typed.trim()).ok()?;
    let web = match url.host()? {
        _ if url.scheme() == "https" => true,
        Host::Domain(name) => url.scheme() == "http" && name == "localhost",
        Host::Ipv4(address) => url.scheme() == "http" && address.is_loopback(),
        Host::Ipv6(address) => url.scheme() == "http" && address.is_loopback(),
    };
    web.then(|| Url::parse(&url.origin().ascii_serialization()).ok())
        .flatten()
}

/// Which side needs an update to work with the other.
#[derive(Debug, PartialEq, Eq)]
pub enum Outdated {
    Server,
    App,
}

/// Which side needs an update for the server release that the server sends as `Selah-Version`, if any. A server
/// release of a newer major version needs a newer App; an older or unreadable release needs a server upgrade.
pub fn outdated(server_release: &str) -> Option<Outdated> {
    match Version::parse(server_release) {
        Ok(release) if release.major > OLDEST_SUPPORTED_SERVER.major => Some(Outdated::App),
        Ok(release) if release >= OLDEST_SUPPORTED_SERVER => None,
        _ => Some(Outdated::Server),
    }
}

/// One API response as one block of bytes for the webview: the length of the head as 4 bytes in big-endian order,
/// the head as JSON, then the body. The body crosses IPC as raw bytes, not as a JSON array of numbers.
pub fn framed(head: &[u8], body: &[u8]) -> Option<Vec<u8>> {
    let length = u32::try_from(head.len()).ok()?.to_be_bytes();
    Some([&length, head, body].concat())
}

/// Whether the server answered `POST /api/v1/app-sessions` as a release without the App sign-in: such a release
/// answers each `/api` path it does not know with `404`.
pub fn lacks_app_sign_in(status: StatusCode) -> bool {
    status == StatusCode::NOT_FOUND
}

/// Whether the webview may send a request to this path: only the API, so the token goes to nothing else.
pub fn is_api(path_and_query: &str) -> bool {
    // The URL parser also resolves dot segments that are percent-encoded, such as `%2e%2e`.
    let resolved = Url::parse("https://selah.invalid").and_then(|base| base.join(path_and_query));
    path_and_query.starts_with("/api/v1/") && resolved.is_ok_and(|url| url.path().starts_with("/api/v1/"))
}

/// Whether the App passes on this request header from the webview. The Rust process sets the credentials itself.
pub fn passes_on(header: &str) -> bool {
    ["accept", "content-type", "if-match", "idempotency-key"]
        .iter()
        .any(|name| header.eq_ignore_ascii_case(name))
}

#[cfg(test)]
mod tests;
