use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use url::Url;

/// How long a pending sign-in waits for its deep link. The member may request a sign-in link by email in between,
/// and the server keeps the App sign-in request of the browser for 10 minutes after that.
const PENDING_SECONDS: u64 = 15 * 60;

/// A sign-in that the App started in the system browser and that the deep link with the App authorization code ends.
/// The App keeps it in the secure storage, so the sign-in finishes after Android ends the App's process.
#[derive(Serialize, Deserialize)]
pub struct PendingSignIn {
    verifier: String,
    state: String,
    started_at: u64,
    /// Whether the code verifies the member of the App session again, instead of starting an App session.
    #[serde(default)]
    reauthenticates: bool,
}

/// The pending sign-in and the page of the web client that the system browser opens for it
/// (docs/architecture/security.md#tauri-app rule 1).
pub fn begin(
    server: &Url,
    verifier: [u8; 32],
    state: [u8; 16],
    now: u64,
    reauthenticates: bool,
) -> (PendingSignIn, Url) {
    let verifier = URL_SAFE_NO_PAD.encode(verifier);
    let state = URL_SAFE_NO_PAD.encode(state);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(&verifier));
    let mut page = server.join("/app-sign-in").unwrap_or_else(|_| server.clone());
    let reauthenticate = if reauthenticates { "&reauthenticate" } else { "" };
    page.set_fragment(Some(&format!(
        "code_challenge={challenge}&state={state}{reauthenticate}"
    )));
    (
        PendingSignIn {
            verifier,
            state,
            started_at: now,
            reauthenticates,
        },
        page,
    )
}

impl PendingSignIn {
    /// The pending sign-in as the secure storage keeps it.
    pub fn stored(&self) -> Option<String> {
        serde_json::to_string(self).ok()
    }

    /// The pending sign-in that the secure storage kept, while it is younger than `PENDING_SECONDS` at `now`.
    pub fn from_stored(stored: &str, now: u64) -> Option<Self> {
        let pending: Self = serde_json::from_str(stored).ok()?;
        (now.checked_sub(pending.started_at)? < PENDING_SECONDS).then_some(pending)
    }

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

    pub const fn reauthenticates(&self) -> bool {
        self.reauthenticates
    }
}

#[cfg(test)]
mod tests;
