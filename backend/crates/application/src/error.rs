use std::future::Future;
use std::pin::Pin;
use std::time::Duration;

/// A failure a use case reports. The `api` crate maps each variant to one problem type.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum AppError {
    /// The resource does not exist, or the caller may not know that it does.
    NotFound,
    /// The request has no valid session, or the email and password do not match.
    Unauthenticated,
    /// The session was revoked, so the device deletes its offline storage.
    SessionRevoked,
    /// The member must have MFA and has none, so they can only set it up.
    MfaRequired,
    /// The member must have MFA and only their passkey is one, so another sign-in method does not sign them in.
    PasskeyRequired,
    /// The member verified their identity too long ago for a sensitive operation.
    ReauthenticationRequired,
    /// The change leaves a member who must have MFA without it.
    LastMfa,
    /// The actor may read the resource but not change it.
    Forbidden,
    /// The change breaks a rule about other resources, such as one member per email.
    Conflict,
    /// The change names a revision that is no longer the resource's current one.
    PreconditionFailed,
    /// Another version has the catalog number.
    CatalogNumberTaken,
    /// The member sent the idempotency key with another request.
    IdempotencyKeyReused,
    /// The request body is larger than the operation allows.
    TooLarge,
    /// The uploaded file is in no format that the operation accepts.
    UnsupportedFormat,
    /// The password is not the one of the signed-in member.
    WrongPassword,
    /// The TOTP code or the recovery code is wrong or used.
    WrongCode,
    /// The browser waits for no new passkey, or the authenticator's answer fails a check.
    PasskeyRefused,
    /// The caller must wait this long before the next try.
    RateLimited(Duration),
    /// A port's dependency, such as the database, did not answer.
    Unavailable(String),
    /// A port returned something no rule allows, such as an invalid row.
    Unexpected(String),
}

pub type PortFuture<'a, T> = Pin<Box<dyn Future<Output = Result<T, AppError>> + Send + 'a>>;
