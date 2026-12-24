use std::sync::Arc;
use std::time::{Duration, SystemTime};

use domain::audit::{AuditAction, AuditEvent};
use domain::identity::{
    Email, PENDING_SIGN_IN_LIFETIME, RECOVERY_CODE_COUNT, RecoveryCode, SecondFactorCode, Token, TokenHash, TotpCode,
};
use domain::shared::MemberId;

use super::{Throttle, TokenSource, event};
use crate::audit::AuditLog;
use crate::clock::Clock;
use crate::error::{AppError, PortFuture};

const FAILURE_LIMIT: usize = 5;
const FAILURE_WINDOW: Duration = Duration::from_mins(15);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TotpStatus {
    pub enabled: bool,
    pub recovery_codes_left: u32,
}

/// What a right code changes, so that it works only once.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Proof {
    /// The time step of a TOTP code. The store refuses a step that is not later than the last one it stored.
    TimeStep(i64),
    /// The store removes the recovery code, and refuses one that it does not have.
    RecoveryCode(TokenHash),
}

/// Each method that takes a proof uses it up in the same transaction as its change and its event. When the store
/// refuses the proof, it changes nothing.
pub trait TotpStore: Send + Sync {
    fn status(&self, member: MemberId) -> PortFuture<'_, TotpStatus>;
    /// Stores the encrypted secret, not enabled, in place of an earlier one that is not enabled. Resolves to the
    /// member's email, or to `None` when TOTP is enabled. Fails with `AppError::Unauthenticated`, and stores nothing,
    /// when the member's `session` has ended.
    fn enrol(&self, member: MemberId, session: TokenHash, sealed: Vec<u8>) -> PortFuture<'_, Option<Email>>;
    /// The member's encrypted secret, if it has one that is or is not `enabled`.
    fn sealed_secret(&self, member: MemberId, enabled: bool) -> PortFuture<'_, Option<Vec<u8>>>;
    /// Enables the secret, uses the time step up and stores the recovery codes. Resolves to `false` when `sealed` is not
    /// the member's secret to enable, such as after another tab replaced it. Fails with `AppError::Unauthenticated`, and
    /// changes nothing, when the member's `session` has ended.
    fn enable(
        &self,
        member: MemberId,
        session: TokenHash,
        sealed: Vec<u8>,
        time_step: i64,
        recovery_codes: Vec<TokenHash>,
        event: AuditEvent,
    ) -> PortFuture<'_, bool>;
    /// Removes the secret, the recovery codes and the pending sign-ins of the member. Resolves to whether the store
    /// accepted the proof. Fails with `AppError::LastMfa`, and keeps the proof, when the member must have MFA and has no
    /// passkey.
    fn disable(&self, member: MemberId, proof: Proof, event: AuditEvent) -> PortFuture<'_, bool>;
    /// Replaces the recovery codes. Resolves to whether the store accepted the proof.
    fn replace_recovery_codes(
        &self,
        member: MemberId,
        proof: Proof,
        recovery_codes: Vec<TokenHash>,
        event: AuditEvent,
    ) -> PortFuture<'_, bool>;
    /// The member of a pending sign-in that was created after `created_after`.
    fn pending_member(&self, pending: TokenHash, created_after: SystemTime) -> PortFuture<'_, Option<MemberId>>;
    /// Removes the pending sign-in and starts a web session of its member. Resolves to the number of recovery codes left,
    /// or to `None` when the pending sign-in is gone or the store refuses the proof.
    fn finish_sign_in(
        &self,
        pending: TokenHash,
        proof: Proof,
        session: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, Option<u32>>;
    /// Records that the member verified their identity in the session at the time of the event. Resolves to whether the
    /// store accepted the proof. Fails with `AppError::Unauthenticated`, and keeps the proof, when the member's
    /// `session` has ended.
    fn reauthenticate_with_code(
        &self,
        member: MemberId,
        session: TokenHash,
        proof: Proof,
        event: AuditEvent,
    ) -> PortFuture<'_, bool>;
}

pub struct NewSecret {
    /// The base32 text that an authenticator App reads.
    pub secret: String,
    pub sealed: Vec<u8>,
}

/// Creates, protects and checks TOTP secrets and recovery codes. An encrypted secret opens only for the member it was created for.
pub trait TotpSecrets: Send + Sync {
    /// # Errors
    ///
    /// Returns `AppError::Unexpected` when the operating system gives no random bytes or the encryption fails.
    fn generate(&self, member: MemberId) -> Result<NewSecret, AppError>;
    /// The `otpauth:` URI of the secret.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unexpected` when the secret or the email does not fit in the URI.
    fn uri(&self, secret: &str, email: &Email) -> Result<String, AppError>;
    /// The time step that the code belongs to: the one of `now`, the one before or the one after.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unexpected` when the secret does not open, such as after the operator changed the key.
    fn time_step(
        &self,
        member: MemberId,
        sealed: &[u8],
        code: &TotpCode,
        now: SystemTime,
    ) -> Result<Option<i64>, AppError>;
    /// # Errors
    ///
    /// Returns `AppError::Unexpected` when the operating system gives no random bytes.
    fn recovery_code(&self) -> Result<RecoveryCode, AppError>;
    fn hash_recovery_code(&self, code: &RecoveryCode) -> TokenHash;
}

pub struct Enrolment {
    pub secret: String,
    pub uri: String,
}

#[derive(Debug, PartialEq, Eq)]
pub struct FinishedSignIn {
    pub session: Token,
    pub recovery_codes_left: u32,
}

/// The use cases of the second factor: TOTP and recovery codes. All of them count wrong codes together, 5 of one member
/// in 15 minutes.
pub struct Totp {
    store: Arc<dyn TotpStore>,
    secrets: Arc<dyn TotpSecrets>,
    audit: Arc<dyn AuditLog>,
    tokens: Arc<dyn TokenSource>,
    clock: Arc<dyn Clock>,
    throttle: Throttle<MemberId>,
}

impl Totp {
    #[must_use]
    pub fn new(
        store: Arc<dyn TotpStore>,
        secrets: Arc<dyn TotpSecrets>,
        audit: Arc<dyn AuditLog>,
        tokens: Arc<dyn TokenSource>,
        clock: Arc<dyn Clock>,
    ) -> Self {
        Self {
            store,
            secrets,
            audit,
            tokens,
            clock,
            throttle: Throttle::new(FAILURE_LIMIT, FAILURE_WINDOW),
        }
    }

    /// # Errors
    ///
    /// Returns the store's error.
    pub async fn status(&self, member: MemberId) -> Result<TotpStatus, AppError> {
        self.store.status(member).await
    }

    /// Creates a secret that `activate` enables.
    ///
    /// # Errors
    ///
    /// Returns `AppError::NotFound` when TOTP is enabled, `AppError::Unauthenticated` when the member's `session` has
    /// ended, or a port's error.
    pub async fn enrol(&self, member: MemberId, session: &Token) -> Result<Enrolment, AppError> {
        let NewSecret { secret, sealed } = self.secrets.generate(member)?;
        let session = self.tokens.hash(session);
        let enrolled = self.store.enrol(member, session, sealed).await?;
        let email = enrolled.ok_or(AppError::NotFound)?;
        let uri = self.secrets.uri(&secret, &email)?;
        Ok(Enrolment { secret, uri })
    }

    /// Enables TOTP when the code belongs to the member's new secret, and returns the recovery codes.
    ///
    /// # Errors
    ///
    /// Returns `AppError::RateLimited` after 5 wrong codes in 15 minutes, `AppError::NotFound` when the member has no
    /// secret to enable, `AppError::WrongCode` when the code is wrong or a recovery code, `AppError::Unauthenticated`
    /// when the member's `session` has ended, or a port's error.
    pub async fn activate(
        &self,
        member: MemberId,
        session: &Token,
        code: &SecondFactorCode,
    ) -> Result<Vec<RecoveryCode>, AppError> {
        let sealed = self.sealed_secret(member, false).await?;
        let now = self.admit(member)?;
        let SecondFactorCode::Totp(code) = code else {
            return Err(AppError::WrongCode);
        };
        let time_step = self.time_step(member, &sealed, code, now)?;
        let (codes, hashes) = self.recovery_codes()?;
        let event = event(Some(member), AuditAction::TotpEnabled, now);
        let session = self.tokens.hash(session);
        let enabled = self
            .store
            .enable(member, session, sealed, time_step, hashes, event)
            .await?;
        enabled.then_some(()).ok_or(AppError::NotFound)?;
        self.throttle.forgive(&member, now);
        Ok(codes)
    }

    /// Disables TOTP and removes the recovery codes.
    ///
    /// # Errors
    ///
    /// Returns `AppError::RateLimited` after 5 wrong codes in 15 minutes, `AppError::NotFound` when TOTP is not
    /// enabled, `AppError::WrongCode` when the code is wrong or used, `AppError::LastMfa` when the member must have MFA
    /// and has no passkey, or a port's error.
    pub async fn deactivate(&self, member: MemberId, code: &SecondFactorCode) -> Result<(), AppError> {
        let (now, proof) = self.checked(member, code).await?;
        let event = event(Some(member), AuditAction::TotpDisabled, now);
        let accepted = self.store.disable(member, proof, event).await?;
        self.accept(member, now, accepted)
    }

    /// Returns new recovery codes. The earlier ones no longer work.
    ///
    /// # Errors
    ///
    /// Returns the errors of `deactivate`.
    pub async fn regenerate_recovery_codes(
        &self,
        member: MemberId,
        code: &SecondFactorCode,
    ) -> Result<Vec<RecoveryCode>, AppError> {
        let (now, proof) = self.checked(member, code).await?;
        let (codes, hashes) = self.recovery_codes()?;
        let event = event(Some(member), AuditAction::RecoveryCodesRegenerated, now);
        let accepted = self.store.replace_recovery_codes(member, proof, hashes, event).await?;
        self.accept(member, now, accepted)?;
        Ok(codes)
    }

    /// Turns a pending sign-in into a session when the code is right.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unauthenticated` when no sign-in of the last 10 minutes waits with the token,
    /// `AppError::RateLimited` after 5 wrong codes of the member in 15 minutes, `AppError::WrongCode` when the code is
    /// wrong or used, or a port's error.
    pub async fn finish_sign_in(&self, pending: &Token, code: &SecondFactorCode) -> Result<FinishedSignIn, AppError> {
        let pending = self.tokens.hash(pending);
        let created_after = self.clock.now() - PENDING_SIGN_IN_LIFETIME;
        let member = self
            .store
            .pending_member(pending, created_after)
            .await?
            .ok_or(AppError::Unauthenticated)?;
        let sealed = self.sealed_secret(member, true).await?;
        let now = self.admit(member)?;
        let session = self.tokens.generate();
        let left = match self.proof(member, &sealed, code, now) {
            Ok(proof) => {
                let action = match proof {
                    Proof::TimeStep(_) => AuditAction::SignInSucceeded,
                    Proof::RecoveryCode(_) => AuditAction::SignInWithRecoveryCode,
                };
                let (session, event) = (self.tokens.hash(&session), event(Some(member), action, now));
                self.store.finish_sign_in(pending, proof, session, event).await?
            }
            Err(AppError::WrongCode) => None,
            Err(error) => return Err(error),
        };
        let Some(recovery_codes_left) = left else {
            let event = event(Some(member), AuditAction::SignInFailed, now);
            self.audit.record(event).await?;
            return Err(AppError::WrongCode);
        };
        self.throttle.forgive(&member, now);
        Ok(FinishedSignIn {
            session,
            recovery_codes_left,
        })
    }

    /// Verifies the member, whose password was right, in the session again. `Identity::reauthenticate` calls it.
    pub(super) async fn reauthenticate(
        &self,
        member: MemberId,
        session: &Token,
        code: &SecondFactorCode,
    ) -> Result<(), AppError> {
        let sealed = self.sealed_secret(member, true).await?;
        let now = self.admit(member)?;
        let accepted = match self.proof(member, &sealed, code, now) {
            Ok(proof) => {
                let event = event(Some(member), AuditAction::ReauthenticationSucceeded, now);
                let session = self.tokens.hash(session);
                self.store
                    .reauthenticate_with_code(member, session, proof, event)
                    .await?
            }
            Err(AppError::WrongCode) => false,
            Err(error) => return Err(error),
        };
        if !accepted {
            let event = event(Some(member), AuditAction::ReauthenticationFailed, now);
            self.audit.record(event).await?;
        }
        self.accept(member, now, accepted)
    }

    /// Read before `admit`, so a request without a secret does not count as a wrong code.
    async fn sealed_secret(&self, member: MemberId, enabled: bool) -> Result<Vec<u8>, AppError> {
        let sealed = self.store.sealed_secret(member, enabled).await?;
        sealed.ok_or(AppError::NotFound)
    }

    fn admit(&self, member: MemberId) -> Result<SystemTime, AppError> {
        let now = self.clock.now();
        self.throttle.admit(&member, now).map_err(AppError::RateLimited)?;
        Ok(now)
    }

    fn accept(&self, member: MemberId, now: SystemTime, accepted: bool) -> Result<(), AppError> {
        if !accepted {
            return Err(AppError::WrongCode);
        }
        self.throttle.forgive(&member, now);
        Ok(())
    }

    async fn checked(&self, member: MemberId, code: &SecondFactorCode) -> Result<(SystemTime, Proof), AppError> {
        let sealed = self.sealed_secret(member, true).await?;
        let now = self.admit(member)?;
        Ok((now, self.proof(member, &sealed, code, now)?))
    }

    /// A secret that does not open says nothing about the code, so the try does not count as a wrong code.
    fn time_step(&self, member: MemberId, sealed: &[u8], code: &TotpCode, now: SystemTime) -> Result<i64, AppError> {
        self.secrets
            .time_step(member, sealed, code, now)
            .inspect_err(|_| self.throttle.forgive(&member, now))?
            .ok_or(AppError::WrongCode)
    }

    /// A recovery code needs no secret, so it works after the operator lost the key.
    fn proof(
        &self,
        member: MemberId,
        sealed: &[u8],
        code: &SecondFactorCode,
        now: SystemTime,
    ) -> Result<Proof, AppError> {
        match code {
            SecondFactorCode::Recovery(code) => Ok(Proof::RecoveryCode(self.secrets.hash_recovery_code(code))),
            SecondFactorCode::Totp(code) => self.time_step(member, sealed, code, now).map(Proof::TimeStep),
        }
    }

    fn recovery_codes(&self) -> Result<(Vec<RecoveryCode>, Vec<TokenHash>), AppError> {
        let codes = (0..RECOVERY_CODE_COUNT)
            .map(|_| self.secrets.recovery_code())
            .collect::<Result<Vec<_>, _>>()?;
        let hashes = codes.iter().map(|code| self.secrets.hash_recovery_code(code)).collect();
        Ok((codes, hashes))
    }
}

#[cfg(test)]
pub(in crate::identity) mod tests;
