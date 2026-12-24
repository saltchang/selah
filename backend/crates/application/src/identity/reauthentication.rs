use domain::audit::AuditAction;
use domain::identity::{CodeVerifier, Password, RECENT_AUTHENTICATION, SecondFactorCode, Token};
use domain::shared::MemberId;

use super::{Identity, Totp, VerificationMethods, event};
use crate::error::AppError;

/// The use cases of a member who verifies their identity again before a sensitive operation.
impl Identity {
    /// Lets a sensitive operation of the session go on.
    ///
    /// # Errors
    ///
    /// Returns `AppError::ReauthenticationRequired` when the member did not verify their identity in the session in the
    /// last 15 minutes, `AppError::Unauthenticated` when the session has ended, or the store's error.
    pub async fn require_recent_authentication(&self, session: &Token) -> Result<(), AppError> {
        let authenticated_at = self.store.authenticated_at(self.tokens.hash(session)).await?;
        let authenticated_at = authenticated_at.ok_or(AppError::Unauthenticated)?;
        (authenticated_at + RECENT_AUTHENTICATION > self.clock.now())
            .then_some(())
            .ok_or(AppError::ReauthenticationRequired)
    }

    /// # Errors
    ///
    /// Returns the store's error.
    pub async fn verification_methods(&self, member: MemberId) -> Result<VerificationMethods, AppError> {
        self.store.verification_methods(member).await
    }

    /// Verifies the member with their password, and with a code when they enabled TOTP. Counts a wrong password together
    /// with the sign-ins of the member's email, and a wrong code together with the other codes of the member.
    ///
    /// # Errors
    ///
    /// Returns `AppError::RateLimited` after 5 failures in 15 minutes, `AppError::WrongPassword` when the password is
    /// wrong or does not verify this member, `AppError::WrongCode` when the code is wrong, used or missing,
    /// `AppError::Unauthenticated` when the session has ended, or a port's error.
    pub async fn reauthenticate(
        &self,
        member: MemberId,
        session: &Token,
        password: &Password,
        code: Option<&SecondFactorCode>,
        totp: &Totp,
    ) -> Result<(), AppError> {
        let now = self.clock.now();
        let methods = self.store.verification_methods(member).await?;
        self.throttle
            .admit(&methods.email, now)
            .map_err(AppError::RateLimited)?;
        if !self.hasher.verify(password, methods.password_hash.as_deref()).await? {
            let failed = event(Some(member), AuditAction::ReauthenticationFailed, now);
            self.audit.record(failed).await?;
            return Err(AppError::WrongPassword);
        }
        self.throttle.forgive(&methods.email, now);
        if methods.needs_code {
            return totp
                .reauthenticate(member, session, code.ok_or(AppError::WrongCode)?)
                .await;
        }
        let succeeded = event(Some(member), AuditAction::ReauthenticationSucceeded, now);
        self.store
            .reauthenticate(member, self.tokens.hash(session), succeeded)
            .await
    }

    /// Lets the App session take over the authentication time of the web session that created the App authorization code.
    /// Uses the code up.
    ///
    /// # Errors
    ///
    /// Returns `AppError::WrongCode` when the code is unknown, used, expired or of another member, or the verifier does
    /// not match, `AppError::Unauthenticated` when the session has ended, or the store's error.
    pub async fn reauthenticate_app(
        &self,
        member: MemberId,
        session: &Token,
        code: &Token,
        verifier: &CodeVerifier,
    ) -> Result<(), AppError> {
        let event = event(Some(member), AuditAction::ReauthenticationSucceeded, self.clock.now());
        let (code, challenge) = (self.tokens.hash(code), self.tokens.challenge(verifier));
        let accepted = self
            .store
            .reauthenticate_app(code, challenge, member, self.tokens.hash(session), event)
            .await?;
        accepted.then_some(()).ok_or(AppError::WrongCode)
    }
}

#[cfg(test)]
mod tests;
