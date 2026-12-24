use std::fmt;
use std::time::{Duration, SystemTime};

use crate::shared::{InvitationId, MemberId, PasskeyId, Role, is_printable, text};

mod second_factor;

pub use second_factor::{RECOVERY_CODE_COUNT, RecoveryCode, SecondFactorCode, TotpCode};

pub const SETUP_LINK_LIFETIME: Duration = Duration::from_mins(30);
pub const SIGN_IN_ATTEMPT_LIFETIME: Duration = Duration::from_mins(10);
/// How long a browser can answer a passkey challenge. The browser stops waiting for the authenticator at the same time.
pub const PASSKEY_CHALLENGE_LIFETIME: Duration = Duration::from_mins(5);
/// How long the server waits for the TOTP code after the first factor.
pub const PENDING_SIGN_IN_LIFETIME: Duration = Duration::from_mins(10);
pub const INVITATION_LIFETIME: Duration = Duration::from_hours(7 * 24);
pub const SESSION_IDLE_TIMEOUT: Duration = Duration::from_hours(30 * 24);
pub const SESSION_ABSOLUTE_TIMEOUT: Duration = Duration::from_hours(90 * 24);
pub const APP_AUTHORIZATION_LIFETIME: Duration = Duration::from_mins(5);
/// How long after a member verified their identity a session may do a sensitive operation.
pub const RECENT_AUTHENTICATION: Duration = Duration::from_mins(15);

const EMAIL_MAX_CHARS: usize = 254;
const DISPLAY_NAME_MAX_CHARS: usize = 100;
const PASSKEY_NAME_MAX_CHARS: usize = 100;
const PASSWORD_CHARS: std::ops::RangeInclusive<usize> = 12..=128;
const TOKEN_CHARS: usize = 64;
const CODE_VERIFIER_CHARS: std::ops::RangeInclusive<usize> = 43..=128;

/// Whether the deployment requires MFA (docs/architecture/security.md#帳號).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MfaPolicy {
    Required,
    Optional,
}

impl MfaPolicy {
    /// The roles whose members must have MFA.
    #[must_use]
    pub const fn roles(self) -> &'static [Role] {
        match self {
            Self::Required => &[Role::Administrator, Role::Editor],
            Self::Optional => &[],
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum IdentityError {
    InvalidEmail,
    InvalidDisplayName,
    InvalidPasskeyName,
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

/// The name that other members see.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DisplayName(String);

impl DisplayName {
    /// Trims the name, which must then hold 1 to 100 characters and no control character.
    ///
    /// # Errors
    ///
    /// Returns `IdentityError::InvalidDisplayName` when the name breaks that rule.
    pub fn parse(raw: &str) -> Result<Self, IdentityError> {
        let name = raw.trim();
        let fits = (1..=DISPLAY_NAME_MAX_CHARS).contains(&name.chars().count());
        if !fits || name.chars().any(char::is_control) {
            return Err(IdentityError::InvalidDisplayName);
        }
        Ok(Self(name.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// The name that a member gives a passkey to tell it from their other passkeys.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PasskeyName(String);

impl PasskeyName {
    /// Trims the name, which must then hold 1 to 100 characters and no control character.
    ///
    /// # Errors
    ///
    /// Returns `IdentityError::InvalidPasskeyName` when the name breaks that rule.
    pub fn parse(raw: &str) -> Result<Self, IdentityError> {
        text(raw, PASSKEY_NAME_MAX_CHARS, is_printable)
            .map(Self)
            .ok_or(IdentityError::InvalidPasskeyName)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// A passkey as its member sees it in the personal settings.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Passkey {
    pub id: PasskeyId,
    pub name: PasskeyName,
    pub created_at: SystemTime,
    /// Absent before the first sign-in with it.
    pub last_used_at: Option<SystemTime>,
}

/// A member as the member list shows it.
// shortcut: no status, because every member is active; add it with the first way to suspend a member.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Member {
    pub id: MemberId,
    /// Absent for a member who has not given a name.
    pub display_name: Option<DisplayName>,
    /// Absent when the reader's role may not read emails.
    pub email: Option<Email>,
    pub role: Role,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InvitationStatus {
    Pending,
    Accepted,
    Expired,
    Revoked,
}

impl InvitationStatus {
    const ALL: [Self; 4] = [Self::Pending, Self::Accepted, Self::Expired, Self::Revoked];

    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Accepted => "accepted",
            Self::Expired => "expired",
            Self::Revoked => "revoked",
        }
    }

    #[must_use]
    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|status| status.as_str() == name)
    }

    /// The status at `now`: a pending invitation is expired from `expires_at` on.
    #[must_use]
    pub fn at(self, now: SystemTime, expires_at: SystemTime) -> Self {
        match self {
            Self::Pending if expires_at <= now => Self::Expired,
            status => status,
        }
    }
}

/// Whether the server mailed the current link of an invitation.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MailStatus {
    Queued,
    Sent,
    /// SMTP is not configured, the last try to send the mail failed, or an administrator hands the link over.
    NotSent,
}

impl MailStatus {
    const ALL: [Self; 3] = [Self::Queued, Self::Sent, Self::NotSent];

    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Queued => "queued",
            Self::Sent => "sent",
            Self::NotSent => "not_sent",
        }
    }

    #[must_use]
    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|status| status.as_str() == name)
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Invitation {
    pub id: InvitationId,
    pub email: Email,
    pub role: Role,
    pub status: InvitationStatus,
    pub expires_at: SystemTime,
    pub mail: MailStatus,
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

/// The secret of a session, a setup link, a sign-in link, an invitation, a sign-in attempt or a pending sign-in: 256
/// random bits as 64 hex characters. `Debug` does not print it.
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
