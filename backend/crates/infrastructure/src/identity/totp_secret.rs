use std::time::SystemTime;

use application::error::AppError;
use application::identity::{NewSecret, TotpSecrets};
use aws_lc_rs::rand::fill;
use chacha20poly1305::aead::{Aead, Payload};
use chacha20poly1305::{Key, KeyInit, XChaCha20Poly1305, XNonce};
use domain::identity::{Email, RecoveryCode, Token, TokenHash, TotpCode};
use domain::shared::MemberId;
use totp_rs::{Builder, Secret, Totp};

use super::token::sha256;

const ISSUER: &str = "selah";
const SECRET_BYTES: usize = 20;
const NONCE_BYTES: usize = 24;
/// XChaCha20-Poly1305 with the key of `auth.totp_key`. Another algorithm or key gets another number.
const FORMAT: u8 = 1;

/// The 256-bit key of `auth.totp_key`.
pub struct TotpKey([u8; 32]);

impl TotpKey {
    /// The key that `selah generate-key` printed: 64 lowercase hex characters.
    #[must_use]
    pub fn parse(raw: &str) -> Option<Self> {
        let hex = Token::parse(raw.to_owned()).ok()?;
        let mut key = [0; 32];
        for (byte, digits) in key.iter_mut().zip(hex.expose().as_bytes().chunks(2)) {
            *byte = u8::from_str_radix(str::from_utf8(digits).ok()?, 16).ok()?;
        }
        Some(Self(key))
    }
}

/// TOTP secrets of 160 random bits, encrypted with XChaCha20-Poly1305. The member's ID is the associated data, so the
/// secret of one member does not open for another. The encrypted form is `FORMAT`, the nonce and the ciphertext.
pub struct SealedTotpSecrets {
    cipher: XChaCha20Poly1305,
}

impl SealedTotpSecrets {
    #[must_use]
    pub fn new(key: &TotpKey) -> Self {
        Self {
            cipher: XChaCha20Poly1305::new(&Key::from(key.0)),
        }
    }

    fn open(&self, member: MemberId, sealed: &[u8]) -> Option<Vec<u8>> {
        let (nonce, ciphertext) = sealed.strip_prefix(&[FORMAT])?.split_first_chunk::<NONCE_BYTES>()?;
        let member = member.as_uuid();
        let payload = Payload {
            msg: ciphertext,
            aad: member.as_bytes(),
        };
        self.cipher.decrypt(&XNonce::from(*nonce), payload).ok()
    }
}

impl TotpSecrets for SealedTotpSecrets {
    fn generate(&self, member: MemberId) -> Result<NewSecret, AppError> {
        let secret: [u8; SECRET_BYTES] = random()?;
        let nonce: [u8; NONCE_BYTES] = random()?;
        let member = member.as_uuid();
        let payload = Payload {
            msg: &secret,
            aad: member.as_bytes(),
        };
        let ciphertext = self
            .cipher
            .encrypt(&XNonce::from(nonce), payload)
            .map_err(|_| AppError::Unexpected("the TOTP secret was not encrypted".to_owned()))?;
        Ok(NewSecret {
            secret: Secret::from(secret).to_base32(),
            sealed: [&[FORMAT], nonce.as_slice(), &ciphertext].concat(),
        })
    }

    fn uri(&self, secret: &str, email: &Email) -> Result<String, AppError> {
        let secret = Secret::try_from_base32(secret).map_err(|error| AppError::Unexpected(error.to_string()))?;
        totp(secret, email.as_str())
            .and_then(|totp| totp.to_url())
            .map_err(|error| AppError::Unexpected(error.to_string()))
    }

    fn time_step(
        &self,
        member: MemberId,
        sealed: &[u8],
        code: &TotpCode,
        now: SystemTime,
    ) -> Result<Option<i64>, AppError> {
        let secret = self.open(member, sealed).ok_or_else(|| {
            AppError::Unexpected("a TOTP secret was not encrypted with this auth.totp_key".to_owned())
        })?;
        let totp = totp(Secret::from(secret), "member").map_err(|error| AppError::Unexpected(error.to_string()))?;
        let seconds = now
            .duration_since(SystemTime::UNIX_EPOCH)
            .map_err(|error| AppError::Unexpected(error.to_string()))?
            .as_secs();
        Ok(totp
            .check(code.expose(), seconds)
            .and_then(|step| i64::try_from(step).ok()))
    }

    fn recovery_code(&self) -> Result<RecoveryCode, AppError> {
        random().map(RecoveryCode::from_random)
    }

    fn hash_recovery_code(&self, code: &RecoveryCode) -> TokenHash {
        TokenHash(sha256(code.expose()))
    }
}

/// SHA-1, 6 digits and 30 seconds, which every authenticator App supports. It accepts the time step before and after.
fn totp(secret: Secret, account: &str) -> Result<Totp, totp_rs::TotpError> {
    Builder::new()
        .with_secret(secret)
        .with_account_name(account)
        .with_issuer(Some(ISSUER))
        .build()
}

fn random<const N: usize>() -> Result<[u8; N], AppError> {
    let mut bytes = [0; N];
    fill(&mut bytes).map_err(|_| AppError::Unexpected("the operating system gave no random bytes".to_owned()))?;
    Ok(bytes)
}

#[cfg(test)]
mod tests;
