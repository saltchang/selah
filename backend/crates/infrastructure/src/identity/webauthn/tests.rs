use aws_lc_rs::digest::{SHA256, digest};
use aws_lc_rs::rand::SystemRandom;
use aws_lc_rs::signature::{ECDSA_P256_SHA256_ASN1_SIGNING, EcdsaKeyPair, KeyPair};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::Value;

use super::*;

const ORIGIN: &str = "https://selah.example.org";
const CREDENTIAL_ID: [u8; 16] = [7; 16];
const USER_PRESENT: u8 = 0b1;
const USER_VERIFIED: u8 = 0b100;
const HAS_CREDENTIAL: u8 = 0b100_0000;
const VERIFIED: u8 = USER_PRESENT | USER_VERIFIED;

fn verifier() -> WebauthnVerifier {
    WebauthnVerifier::new(ORIGIN).unwrap()
}

fn member() -> MemberId {
    MemberId::new(uuid::Uuid::from_u128(1))
}

fn encoded(bytes: impl AsRef<[u8]>) -> String {
    URL_SAFE_NO_PAD.encode(bytes)
}

fn json_of(options: &str) -> Value {
    serde_json::from_str(options).unwrap()
}

/// An authenticator with one P-256 key, which answers at `origin`.
struct Authenticator {
    key: EcdsaKeyPair,
    origin: &'static str,
}

impl Authenticator {
    fn new() -> Self {
        Self {
            key: EcdsaKeyPair::generate(&ECDSA_P256_SHA256_ASN1_SIGNING).unwrap(),
            origin: ORIGIN,
        }
    }

    fn client_data(&self, kind: &str, options: &str) -> Vec<u8> {
        let challenge = &json_of(options)["challenge"];
        json!({ "type": kind, "challenge": challenge, "origin": self.origin, "crossOrigin": false })
            .to_string()
            .into_bytes()
    }

    fn data(flags: u8, uses: u32) -> Vec<u8> {
        let mut data = digest(&SHA256, b"selah.example.org").as_ref().to_vec();
        data.push(flags);
        data.extend(uses.to_be_bytes());
        data
    }

    fn register(&self, options: &str, flags: u8) -> String {
        let (x, y) = self.key.public_key().as_ref()[1..].split_at(32);
        let mut data = Self::data(flags | HAS_CREDENTIAL, 0);
        data.extend([0; 16]);
        data.extend([0, 16]);
        data.extend(CREDENTIAL_ID);
        // The CBOR map {1: 2, 3: -7, -1: 1, -2: x, -3: y}: an ES256 key.
        data.extend([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 32]);
        data.extend(x);
        data.extend([0x22, 0x58, 32]);
        data.extend(y);
        // The CBOR map {"fmt": "none", "attStmt": {}, "authData": data}.
        let mut attestation = b"\xa3\x63fmt\x64none\x67attStmt\xa0\x68authData\x58".to_vec();
        attestation.push(u8::try_from(data.len()).unwrap());
        attestation.extend(data);
        json!({
            "id": encoded(CREDENTIAL_ID),
            "rawId": encoded(CREDENTIAL_ID),
            "type": "public-key",
            "response": {
                "attestationObject": encoded(attestation),
                "clientDataJSON": encoded(self.client_data("webauthn.create", options)),
            },
            "clientExtensionResults": {},
        })
        .to_string()
    }

    fn sign_in(&self, options: &str, flags: u8, uses: u32) -> String {
        let client_data = self.client_data("webauthn.get", options);
        let data = Self::data(flags, uses);
        let signed = [data.as_slice(), digest(&SHA256, &client_data).as_ref()].concat();
        let signature = self.key.sign(&SystemRandom::new(), &signed).unwrap();
        json!({
            "id": encoded(CREDENTIAL_ID),
            "rawId": encoded(CREDENTIAL_ID),
            "type": "public-key",
            "response": {
                "authenticatorData": encoded(data),
                "clientDataJSON": encoded(client_data),
                "signature": encoded(signature),
                "userHandle": encoded(member().as_uuid()),
            },
            "clientExtensionResults": {},
        })
        .to_string()
    }
}

fn start_registration(registered: Vec<Vec<u8>>) -> PasskeyChallenge {
    let email = Email::parse("member@example.org").unwrap();
    verifier().start_registration(member(), &email, registered).unwrap()
}

fn registered(authenticator: &Authenticator, flags: u8) -> Option<PasskeyCredential> {
    let challenge = start_registration(Vec::new());
    let answer = authenticator.register(&challenge.options, flags);
    verifier().finish_registration(&challenge.state, &answer).unwrap()
}

fn signed_in(authenticator: &Authenticator, credential: &PasskeyCredential, flags: u8, uses: u32) -> Option<u32> {
    let challenge = verifier().start_sign_in(&[]).unwrap();
    let answer = authenticator.sign_in(&challenge.options, flags, uses);
    verifier()
        .finish_sign_in(&challenge.state, &answer, credential)
        .unwrap()
}

#[test]
fn a_passkey_needs_a_domain() {
    assert!(WebauthnVerifier::new("http://localhost:8080").is_some());
    for url in ["http://127.0.0.1:8080", "http://[::1]:8080", "not a URL"] {
        assert!(WebauthnVerifier::new(url).is_none(), "{url}");
    }
}

#[test]
fn a_registration_asks_for_a_verified_member_and_a_passkey_that_needs_no_email() {
    let options = json_of(&start_registration(vec![vec![9; 16]]).options);
    assert_eq!(options["rp"], json!({ "name": "selah", "id": "selah.example.org" }));
    assert_eq!(options["user"]["name"], "member@example.org");
    assert_eq!(options["user"]["id"], encoded(member().as_uuid()));
    let selection = &options["authenticatorSelection"];
    assert_eq!(selection["residentKey"], "required");
    assert_eq!(selection["requireResidentKey"], true);
    assert_eq!(selection["userVerification"], "required");
    assert_eq!(options["excludeCredentials"][0]["id"], encoded([9; 16]));
}

#[test]
fn a_sign_in_asks_for_a_verified_member_and_names_no_passkey() {
    let options = json_of(&verifier().start_sign_in(&[]).unwrap().options);
    assert_eq!(options["userVerification"], "required");
    assert_eq!(options["allowCredentials"], json!([]));
    assert_eq!(options["rpId"], "selah.example.org");
}

#[test]
fn a_challenge_for_given_passkeys_names_them() {
    let authenticator = Authenticator::new();
    let credential = registered(&authenticator, VERIFIED).unwrap();
    let challenge = verifier().start_sign_in(std::slice::from_ref(&credential.id)).unwrap();
    let allowed = &json_of(&challenge.options)["allowCredentials"];
    assert_eq!(
        *allowed,
        json!([{ "type": "public-key", "id": encoded(CREDENTIAL_ID) }])
    );
    let answer = authenticator.sign_in(&challenge.options, VERIFIED, 1);
    let uses = verifier().finish_sign_in(&challenge.state, &answer, &credential);
    assert_eq!(uses.unwrap(), Some(1));
}

#[test]
fn a_registered_passkey_signs_in() {
    let authenticator = Authenticator::new();
    let credential = registered(&authenticator, VERIFIED).unwrap();
    assert_eq!(
        (credential.id.as_slice(), credential.uses),
        (CREDENTIAL_ID.as_slice(), 0)
    );
    assert_eq!(signed_in(&authenticator, &credential, VERIFIED, 1), Some(1));

    let challenge = verifier().start_sign_in(&[]).unwrap();
    let answer = authenticator.sign_in(&challenge.options, VERIFIED, 1);
    let claim = verifier().claim(&answer).unwrap();
    assert_eq!(
        (claim.member, claim.credential_id.as_slice()),
        (member(), CREDENTIAL_ID.as_slice())
    );
}

#[test]
fn a_passkey_that_is_backed_up_and_does_not_count_signs_in_again() {
    const BACKED_UP: u8 = VERIFIED | BACKUP_ELIGIBLE | 0b1_0000;
    let authenticator = Authenticator::new();
    let credential = registered(&authenticator, BACKED_UP).unwrap();
    assert_eq!(signed_in(&authenticator, &credential, BACKED_UP, 0), Some(0));
    assert_eq!(signed_in(&authenticator, &credential, BACKED_UP, 0), Some(0));
}

#[test]
fn an_authenticator_that_did_not_verify_the_member_is_refused() {
    let authenticator = Authenticator::new();
    assert_eq!(registered(&authenticator, USER_PRESENT), None);
    let credential = registered(&authenticator, VERIFIED).unwrap();
    assert_eq!(signed_in(&authenticator, &credential, USER_PRESENT, 1), None);
}

#[test]
fn an_answer_with_another_key_origin_challenge_or_an_old_count_is_refused() {
    let authenticator = Authenticator::new();
    let mut credential = registered(&authenticator, VERIFIED).unwrap();
    assert_eq!(signed_in(&Authenticator::new(), &credential, VERIFIED, 1), None);

    let elsewhere = Authenticator {
        origin: "https://selah.example.com",
        ..Authenticator::new()
    };
    assert_eq!(registered(&elsewhere, VERIFIED), None);

    let [first, second] = [(); 2].map(|()| verifier().start_sign_in(&[]).unwrap());
    let answer = authenticator.sign_in(&first.options, VERIFIED, 1);
    let replayed = verifier().finish_sign_in(&second.state, &answer, &credential);
    assert_eq!(replayed.unwrap(), None);

    credential.uses = 5;
    assert_eq!(signed_in(&authenticator, &credential, VERIFIED, 5), None);
    assert_eq!(signed_in(&authenticator, &credential, VERIFIED, 6), Some(6));
}

#[test]
fn an_answer_that_is_not_from_an_authenticator_is_refused() {
    let credential = registered(&Authenticator::new(), VERIFIED).unwrap();
    let registration = start_registration(Vec::new());
    let sign_in = verifier().start_sign_in(&[]).unwrap();
    assert!(verifier().claim("{}").is_none());
    assert_eq!(verifier().finish_registration(&registration.state, "{}").unwrap(), None);
    assert_eq!(
        verifier().finish_sign_in(&sign_in.state, "{}", &credential).unwrap(),
        None
    );
}

#[test]
fn an_unreadable_state_or_public_key_is_an_unexpected_error() {
    let authenticator = Authenticator::new();
    let mut credential = registered(&authenticator, VERIFIED).unwrap();
    credential.public_key = "{}".to_owned();
    let challenge = verifier().start_sign_in(&[]).unwrap();
    let answer = authenticator.sign_in(&challenge.options, VERIFIED, 1);
    let unreadable = |result| matches!(result, Err(AppError::Unexpected(_)));
    assert!(unreadable(verifier().finish_sign_in(
        &challenge.state,
        &answer,
        &credential
    )));
    assert!(unreadable(verifier().finish_sign_in("{}", &answer, &credential)));
}
