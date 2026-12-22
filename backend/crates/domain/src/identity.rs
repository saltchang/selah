use std::fmt;
use std::time::Duration;

mod second_factor;

pub use second_factor::{RECOVERY_CODE_COUNT, RecoveryCode, SecondFactorCode, TotpCode};

pub const SETUP_LINK_LIFETIME: Duration = Duration::from_mins(30);
pub const SIGN_IN_ATTEMPT_LIFETIME: Duration = Duration::from_mins(10);
/// How long the server waits for the TOTP code after the first factor.
pub const PENDING_SIGN_IN_LIFETIME: Duration = Duration::from_mins(10);
pub const SESSION_IDLE_TIMEOUT: Duration = Duration::from_hours(30 * 24);
pub const SESSION_ABSOLUTE_TIMEOUT: Duration = Duration::from_hours(90 * 24);
pub const APP_AUTHORIZATION_LIFETIME: Duration = Duration::from_mins(5);

const EMAIL_MAX_CHARS: usize = 254;
const PASSWORD_CHARS: std::ops::RangeInclusive<usize> = 12..=128;
const TOKEN_CHARS: usize = 64;
const CODE_VERIFIER_CHARS: std::ops::RangeInclusive<usize> = 43..=128;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum IdentityError {
    InvalidEmail,
    InvalidPassword,
    InvalidToken,
    InvalidCodeVerifier,
    InvalidSecondFactorCode,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Email(String);

impl Email {
    /// Trims and lowercases the email, which must then hold one `@` between two parts, at most 254 characters, and
    /// no whitespace or control character.
    ///
    /// # Errors
    ///
    /// Returns `IdentityError::InvalidEmail` when the email breaks that rule.
    pub fn parse(raw: &str) -> Result<Self, IdentityError> {
        let email = raw.trim().to_lowercase();
        let has_two_parts = email
            .split_once('@')
            .is_some_and(|(local, domain)| !local.is_empty() && !domain.is_empty() && !domain.contains('@'));
        let has_only_allowed_chars = !email.chars().any(|c| c.is_whitespace() || c.is_control());
        if !has_two_parts || !has_only_allowed_chars || email.chars().count() > EMAIL_MAX_CHARS {
            return Err(IdentityError::InvalidEmail);
        }
        Ok(Self(email))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// A password as the member typed it. `Debug` does not print it.
#[derive(PartialEq, Eq)]
pub struct Password(String);

impl Password {
    /// # Errors
    ///
    /// Returns `IdentityError::InvalidPassword` unless the password holds 12 to 128 characters.
    // shortcut: does not check the breached password list; security.md#帳號 needs it before real data.
    pub fn parse(raw: String) -> Result<Self, IdentityError> {
        if !PASSWORD_CHARS.contains(&raw.chars().count()) {
            return Err(IdentityError::InvalidPassword);
        }
        Ok(Self(raw))
    }

    #[must_use]
    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for Password {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("Password(…)")
    }
}

/// The secret of a session, a setup link, a sign-in link, a sign-in attempt or a pending sign-in: 256 random bits as 64
/// hex characters. `Debug` does not print it.
#[derive(PartialEq, Eq)]
pub struct Token(String);

impl Token {
    /// # Errors
    ///
    /// Returns `IdentityError::InvalidToken` unless the token is 64 lowercase hex characters.
    pub fn parse(raw: String) -> Result<Self, IdentityError> {
        let is_hex = raw.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'));
        if raw.len() != TOKEN_CHARS || !is_hex {
            return Err(IdentityError::InvalidToken);
        }
        Ok(Self(raw))
    }

    #[must_use]
    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for Token {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("Token(…)")
    }
}

/// The PKCE code verifier of RFC 7636 that the App keeps while the member signs in. `Debug` does not print it.
pub struct CodeVerifier(String);

impl CodeVerifier {
    /// # Errors
    ///
    /// Returns `IdentityError::InvalidCodeVerifier` unless the verifier holds 43 to 128 characters, each a letter, a
    /// digit, `-`, `.`, `_` or `~`.
    pub fn parse(raw: String) -> Result<Self, IdentityError> {
        let is_unreserved = raw
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~'));
        if !CODE_VERIFIER_CHARS.contains(&raw.len()) || !is_unreserved {
            return Err(IdentityError::InvalidCodeVerifier);
        }
        Ok(Self(raw))
    }

    #[must_use]
    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for CodeVerifier {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("CodeVerifier(…)")
    }
}

/// The SHA-256 hash of a code verifier: the `S256` code challenge of RFC 7636 before base64url encoding.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct CodeChallenge(pub [u8; 32]);

/// The kind of client a session belongs to. The web client sends its token in a cookie, the Tauri App as a bearer
/// token (docs/architecture/security.md#tauri-app rule 5).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Client {
    Web,
    App,
}

impl Client {
    /// The name the database stores.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Web => "web",
            Self::App => "app",
        }
    }
}

/// A service that members sign in with, named the way the API and the database store it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Provider {
    Google,
}

impl Provider {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Google => "google",
        }
    }
}

/// What the database stores of a token or a recovery code.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct TokenHash(pub [u8; 32]);

#[cfg(test)]
mod tests;
