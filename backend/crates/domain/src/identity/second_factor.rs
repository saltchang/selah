use std::fmt;

use super::IdentityError;

pub const RECOVERY_CODE_COUNT: usize = 10;

const TOTP_DIGITS: usize = 6;
const RECOVERY_CODE_CHARS: usize = 16;
const RECOVERY_CODE_GROUP: usize = 4;
/// Crockford's base32, which leaves out the letters that look like a digit or another letter.
const RECOVERY_CODE_ALPHABET: &[u8; 32] = b"0123456789abcdefghjkmnpqrstvwxyz";

/// The 6 digits that an authenticator App shows. `Debug` does not print them.
#[derive(PartialEq, Eq)]
pub struct TotpCode(String);

impl TotpCode {
    #[must_use]
    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for TotpCode {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("TotpCode(…)")
    }
}

/// A single-use code of 80 random bits that stands in for a TOTP code. `Debug` does not print it.
#[derive(Clone, PartialEq, Eq)]
pub struct RecoveryCode(String);

impl RecoveryCode {
    /// Uses the low 5 bits of each random byte.
    #[must_use]
    pub fn from_random(bytes: [u8; RECOVERY_CODE_CHARS]) -> Self {
        let symbols = bytes.map(|byte| char::from(RECOVERY_CODE_ALPHABET[usize::from(byte % 32)]));
        Self(symbols.iter().collect())
    }

    /// The 16 characters without hyphens, which the database stores the hash of.
    #[must_use]
    pub fn expose(&self) -> &str {
        &self.0
    }

    /// The code as the member reads it: 4 groups of 4 characters.
    #[must_use]
    pub fn grouped(&self) -> String {
        let groups: Vec<String> = self
            .0
            .as_bytes()
            .chunks(RECOVERY_CODE_GROUP)
            .map(|group| group.iter().copied().map(char::from).collect())
            .collect();
        groups.join("-")
    }
}

impl fmt::Debug for RecoveryCode {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("RecoveryCode(…)")
    }
}

/// What a member enters after the first factor of a sign-in.
#[derive(Debug, PartialEq, Eq)]
pub enum SecondFactorCode {
    Totp(TotpCode),
    Recovery(RecoveryCode),
}

impl SecondFactorCode {
    /// Ignores case, whitespace and hyphens. 6 digits are a TOTP code and 16 characters of Crockford's base32 are a
    /// recovery code.
    ///
    /// # Errors
    ///
    /// Returns `IdentityError::InvalidSecondFactorCode` when the text is neither.
    pub fn parse(raw: &str) -> Result<Self, IdentityError> {
        let code: String = raw
            .chars()
            .filter(|c| !c.is_whitespace() && *c != '-')
            .map(|c| c.to_ascii_lowercase())
            .collect();
        if code.len() == TOTP_DIGITS && code.bytes().all(|byte| byte.is_ascii_digit()) {
            return Ok(Self::Totp(TotpCode(code)));
        }
        if code.len() == RECOVERY_CODE_CHARS && code.bytes().all(|byte| RECOVERY_CODE_ALPHABET.contains(&byte)) {
            return Ok(Self::Recovery(RecoveryCode(code)));
        }
        Err(IdentityError::InvalidSecondFactorCode)
    }
}

#[cfg(test)]
mod tests;
