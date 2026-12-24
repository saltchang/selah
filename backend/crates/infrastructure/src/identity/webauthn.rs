use application::error::AppError;
use application::identity::passkey::{PasskeyChallenge, PasskeyClaim, PasskeyCredential, PasskeyVerifier};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use domain::identity::Email;
use domain::shared::MemberId;
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::json;
use webauthn_rs::prelude::{
    AttestationFormat, Credential, DiscoverableAuthentication, ParsedAttestation, PasskeyRegistration,
    PublicKeyCredential, RegisterPublicKeyCredential, Url, Webauthn, WebauthnBuilder,
};
use webauthn_rs_core::proto::{RegisteredExtensions, UserVerificationPolicy};

const RELYING_PARTY: &str = "selah";
/// Where the flags are in the authenticator data, after the SHA-256 hash of the relying party ID.
const FLAGS: usize = 32;
const BACKUP_ELIGIBLE: u8 = 0b1000;

/// Passkeys that belong to the domain of the server's public URL.
pub struct WebauthnVerifier {
    webauthn: Webauthn,
}

impl WebauthnVerifier {
    /// `None` when the URL has no domain, such as the URL of an IP address, because no passkey can belong to it.
    #[must_use]
    pub fn new(public_url: &str) -> Option<Self> {
        let origin = Url::parse(public_url).ok()?;
        let webauthn = WebauthnBuilder::new(origin.domain()?, &origin)
            .ok()?
            .rp_name(RELYING_PARTY)
            .build()
            .ok()?;
        Some(Self { webauthn })
    }
}

impl PasskeyVerifier for WebauthnVerifier {
    fn start_registration(
        &self,
        member: MemberId,
        email: &Email,
        registered: Vec<Vec<u8>>,
    ) -> Result<PasskeyChallenge, AppError> {
        let (challenge, state) = self
            .webauthn
            .start_passkey_registration(member.as_uuid(), email.as_str(), email.as_str(), Some(registered))
            .map_err(unexpected)?;
        let mut options = serde_json::to_value(challenge.public_key).map_err(unexpected)?;
        // webauthn-rs asks for a passkey that needs the member's email to sign in.
        options["authenticatorSelection"]["residentKey"] = json!("required");
        options["authenticatorSelection"]["requireResidentKey"] = json!(true);
        Ok(PasskeyChallenge {
            options: options.to_string(),
            state: to_json(&state)?,
        })
    }

    fn finish_registration(&self, state: &str, answer: &str) -> Result<Option<PasskeyCredential>, AppError> {
        let state: PasskeyRegistration = from_json(state)?;
        let Ok(answer) = serde_json::from_str::<RegisterPublicKeyCredential>(answer) else {
            return Ok(None);
        };
        let Ok(passkey) = self.webauthn.finish_passkey_registration(&answer, &state) else {
            return Ok(None);
        };
        let credential = Credential::from(passkey);
        Ok(Some(PasskeyCredential {
            id: credential.cred_id,
            public_key: to_json(&credential.cred)?,
            uses: credential.counter,
        }))
    }

    fn start_sign_in(&self, allowed: &[Vec<u8>]) -> Result<PasskeyChallenge, AppError> {
        let (challenge, state) = self.webauthn.start_discoverable_authentication().map_err(unexpected)?;
        let mut options = serde_json::to_value(challenge.public_key).map_err(unexpected)?;
        // The state holds no list of passkeys, so the caller checks which passkey answered.
        options["allowCredentials"] = allowed
            .iter()
            .map(|id| json!({ "type": "public-key", "id": URL_SAFE_NO_PAD.encode(id) }))
            .collect();
        Ok(PasskeyChallenge {
            options: options.to_string(),
            state: to_json(&state)?,
        })
    }

    fn claim(&self, answer: &str) -> Option<PasskeyClaim> {
        let answer: PublicKeyCredential = serde_json::from_str(answer).ok()?;
        let (member, credential_id) = self.webauthn.identify_discoverable_authentication(&answer).ok()?;
        Some(PasskeyClaim {
            member: MemberId::new(member),
            credential_id: credential_id.to_vec(),
        })
    }

    fn finish_sign_in(
        &self,
        state: &str,
        answer: &str,
        credential: &PasskeyCredential,
    ) -> Result<Option<u32>, AppError> {
        let state: DiscoverableAuthentication = from_json(state)?;
        let Ok(answer) = serde_json::from_str::<PublicKeyCredential>(answer) else {
            return Ok(None);
        };
        // The server does not store whether the passkey can be backed up, so it takes the flag from the signed answer.
        let flags = answer.response.authenticator_data.get(FLAGS);
        let credential = Credential {
            cred_id: credential.id.clone(),
            cred: from_json(&credential.public_key)?,
            counter: credential.uses,
            transports: None,
            user_verified: true,
            backup_eligible: flags.is_some_and(|flags| flags & BACKUP_ELIGIBLE != 0),
            backup_state: false,
            registration_policy: UserVerificationPolicy::Required,
            extensions: RegisteredExtensions::none(),
            attestation: ParsedAttestation::default(),
            attestation_format: AttestationFormat::None,
        };
        let result = self
            .webauthn
            .finish_discoverable_authentication_v2(&answer, state, credential);
        Ok(result.ok().map(|result| result.counter()))
    }
}

fn to_json(value: &impl Serialize) -> Result<String, AppError> {
    serde_json::to_string(value).map_err(unexpected)
}

fn from_json<T: DeserializeOwned>(json: &str) -> Result<T, AppError> {
    serde_json::from_str(json).map_err(unexpected)
}

fn unexpected(error: impl std::fmt::Display) -> AppError {
    AppError::Unexpected(format!("passkey: {error}"))
}

#[cfg(test)]
mod tests;
