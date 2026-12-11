use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use sha2::{Digest, Sha256};
use url::Url;

/// A sign-in that the App started in the system browser and that the deep link with the App authorization code ends.
pub struct PendingSignIn {
    verifier: String,
    state: String,
}

/// The pending sign-in and the page of the web client that the system browser opens for it
/// (docs/architecture/security.md#tauri-app rule 1).
pub fn begin(server: &Url, verifier: [u8; 32], state: [u8; 16]) -> (PendingSignIn, Url) {
    let verifier = URL_SAFE_NO_PAD.encode(verifier);
    let state = URL_SAFE_NO_PAD.encode(state);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(&verifier));
    let mut page = server.join("/app-sign-in").unwrap_or_else(|_| server.clone());
    page.set_fragment(Some(&format!("code_challenge={challenge}&state={state}")));
    (PendingSignIn { verifier, state }, page)
}

impl PendingSignIn {
    /// The App authorization code in a deep link such as `selah://app-sign-in?code=<code>&state=<state>`, when the
    /// link answers this sign-in.
    pub fn code_in(&self, link: &Url) -> Option<String> {
        let answers = link.scheme() == "selah"
            && link.host_str() == Some("app-sign-in")
            && link
                .query_pairs()
                .any(|(name, value)| name == "state" && value == self.state.as_str());
        answers
            .then(|| link.query_pairs().find(|(name, _)| name == "code"))
            .flatten()
            .map(|(_, code)| code.into_owned())
    }

    pub fn verifier(&self) -> &str {
        &self.verifier
    }
}

#[cfg(test)]
mod tests;
