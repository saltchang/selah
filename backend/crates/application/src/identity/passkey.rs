use std::sync::Arc;
use std::time::SystemTime;

use domain::audit::{AuditAction, AuditEvent};
use domain::identity::{Email, PASSKEY_CHALLENGE_LIFETIME, Passkey, PasskeyName, Token, TokenHash};
use domain::shared::{MemberId, PasskeyId};

use super::{TokenSource, event};
use crate::audit::AuditLog;
use crate::clock::Clock;
use crate::error::{AppError, PortFuture};

/// What the server keeps of a passkey to check a sign-in with it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PasskeyCredential {
    pub id: Vec<u8>,
    /// The public key as the `PasskeyVerifier` writes it.
    pub public_key: String,
    /// How many times the authenticator says that it used the passkey. Stays 0 for an authenticator that does not count.
    pub uses: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct StoredPasskey {
    pub id: PasskeyId,
    pub member: MemberId,
    pub credential: PasskeyCredential,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PasskeyPurpose {
    Registration {
        member: MemberId,
        name: PasskeyName,
    },
    SignIn,
    /// The signed-in member verifies their identity again.
    Reauthentication {
        member: MemberId,
    },
}

/// A challenge that waits for the answer of one browser.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PasskeyAttempt {
    pub purpose: PasskeyPurpose,
    /// What the `PasskeyVerifier` needs to check the answer.
    pub state: String,
    pub expires_at: SystemTime,
}

/// The ways to sign in, other than a password and a passkey, that the operator configured.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OtherSignIns {
    /// Every member has an email, so every member can sign in with a link.
    pub sign_in_link: bool,
    /// Only a member with a linked Google account can sign in with Google.
    pub google: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Removal {
    Removed,
    /// The member has no such passkey.
    Unknown,
    /// The member has no other way to sign in, so the store kept the passkey.
    LastSignIn,
    /// The member must have MFA and has no other, so the store kept the passkey.
    LastMfa,
}

/// Each method that takes an event writes it to the activity log in the same transaction as its change.
pub trait PasskeyStore: Send + Sync {
    /// The member's passkeys, the oldest first.
    fn passkeys(&self, member: MemberId) -> PortFuture<'_, Vec<Passkey>>;
    /// The member's email and the credential IDs of the member's passkeys.
    fn registered(&self, member: MemberId) -> PortFuture<'_, (Email, Vec<Vec<u8>>)>;
    /// Stores the browser's attempt and deletes every attempt that expired before `now`.
    fn start_attempt(&self, browser: TokenHash, attempt: PasskeyAttempt, now: SystemTime) -> PortFuture<'_, ()>;
    /// Deletes the browser's attempt, and returns it when it expires after `now`.
    fn take_attempt(&self, browser: TokenHash, now: SystemTime) -> PortFuture<'_, Option<PasskeyAttempt>>;
    /// Resolves to `false`, and changes nothing, when a passkey has the credential ID. Fails with
    /// `AppError::Unauthenticated`, and changes nothing, when the member's `session` has ended.
    fn register(
        &self,
        member: MemberId,
        session: TokenHash,
        name: PasskeyName,
        credential: PasskeyCredential,
        event: AuditEvent,
    ) -> PortFuture<'_, bool>;
    fn find<'a>(&'a self, credential_id: &'a [u8]) -> PortFuture<'a, Option<StoredPasskey>>;
    /// Stores the number of uses, marks the passkey used at the time of the event and starts a web session of its
    /// member, also when the member enabled TOTP. Resolves to `false`, and changes nothing, when the passkey is gone.
    fn sign_in(&self, passkey: PasskeyId, uses: u32, session: TokenHash, event: AuditEvent) -> PortFuture<'_, bool>;
    /// As `sign_in`, but records in the member's `session` that they verified their identity at the time of the event.
    /// Resolves to `false`, and changes nothing, when the member has no such passkey. Fails with
    /// `AppError::Unauthenticated`, and changes nothing, when the session has ended.
    fn reauthenticate_with_passkey(
        &self,
        member: MemberId,
        passkey: PasskeyId,
        uses: u32,
        session: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, bool>;
    /// Removes the member's passkey unless it is the member's last way to sign in. Two removals of one member at the
    /// same time never leave the member without one.
    fn remove(
        &self,
        member: MemberId,
        passkey: PasskeyId,
        others: OtherSignIns,
        event: AuditEvent,
    ) -> PortFuture<'_, Removal>;
}

/// The options that the browser passes to the authenticator, as JSON, and what the server keeps to check the answer.
pub struct PasskeyChallenge {
    pub options: String,
    pub state: String,
}

/// The passkey that an answer says it belongs to, before anything checked its signature.
pub struct PasskeyClaim {
    pub member: MemberId,
    pub credential_id: Vec<u8>,
}

/// Creates `WebAuthn` challenges and checks the answers, which are the JSON that the browser returned. Every challenge
/// requires that the authenticator verifies the member.
pub trait PasskeyVerifier: Send + Sync {
    /// A challenge for a passkey that signs in without an email. An authenticator that holds a passkey of `registered`
    /// refuses it.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unexpected` when the challenge cannot be created.
    fn start_registration(
        &self,
        member: MemberId,
        email: &Email,
        registered: Vec<Vec<u8>>,
    ) -> Result<PasskeyChallenge, AppError>;
    /// The new passkey, or `None` when the answer fails a check.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unexpected` when the state cannot be read.
    fn finish_registration(&self, state: &str, answer: &str) -> Result<Option<PasskeyCredential>, AppError>;
    /// A challenge for one of the passkeys in `allowed`, or for any passkey when it is empty.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unexpected` when the challenge cannot be created.
    fn start_sign_in(&self, allowed: &[Vec<u8>]) -> Result<PasskeyChallenge, AppError>;
    fn claim(&self, answer: &str) -> Option<PasskeyClaim>;
    /// The new number of uses, or `None` when the answer fails a check.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unexpected` when the state or the public key cannot be read.
    fn finish_sign_in(
        &self,
        state: &str,
        answer: &str,
        credential: &PasskeyCredential,
    ) -> Result<Option<u32>, AppError>;
}

/// The token that binds a new attempt to the browser that started it, and the options for the browser.
pub struct StartedPasskey {
    pub browser: Token,
    pub options: String,
}

/// The use cases of passkeys. The server deletes a challenge at the first answer, so no answer works twice.
pub struct Passkeys {
    store: Arc<dyn PasskeyStore>,
    verifier: Arc<dyn PasskeyVerifier>,
    audit: Arc<dyn AuditLog>,
    tokens: Arc<dyn TokenSource>,
    clock: Arc<dyn Clock>,
    others: OtherSignIns,
}

impl Passkeys {
    #[must_use]
    pub fn new(
        store: Arc<dyn PasskeyStore>,
        verifier: Arc<dyn PasskeyVerifier>,
        audit: Arc<dyn AuditLog>,
        tokens: Arc<dyn TokenSource>,
        clock: Arc<dyn Clock>,
        others: OtherSignIns,
    ) -> Self {
        Self {
            store,
            verifier,
            audit,
            tokens,
            clock,
            others,
        }
    }

    /// The member's passkeys, the oldest first.
    ///
    /// # Errors
    ///
    /// Returns the store's error.
    pub async fn list(&self, member: MemberId) -> Result<Vec<Passkey>, AppError> {
        self.store.passkeys(member).await
    }

    /// Starts the registration of a passkey with this name, which expires in 5 minutes.
    ///
    /// # Errors
    ///
    /// Returns a port's error.
    pub async fn start_registration(&self, member: MemberId, name: PasskeyName) -> Result<StartedPasskey, AppError> {
        let (email, registered) = self.store.registered(member).await?;
        let challenge = self.verifier.start_registration(member, &email, registered)?;
        self.start(PasskeyPurpose::Registration { member, name }, challenge)
            .await
    }

    /// Stores the passkey that the authenticator created.
    ///
    /// # Errors
    ///
    /// Returns `AppError::PasskeyRefused` when the member has no unexpired registration in this browser or the answer
    /// fails a check, `AppError::Conflict` when the passkey is already registered, `AppError::Unauthenticated` when the
    /// member's `session` has ended, or a port's error.
    pub async fn finish_registration(
        &self,
        member: MemberId,
        session: &Token,
        browser: &Token,
        answer: &str,
    ) -> Result<(), AppError> {
        let now = self.clock.now();
        let attempt = self.store.take_attempt(self.tokens.hash(browser), now).await?;
        let Some(PasskeyAttempt {
            purpose: PasskeyPurpose::Registration { member: owner, name },
            state,
            ..
        }) = attempt
        else {
            return Err(AppError::PasskeyRefused);
        };
        if owner != member {
            return Err(AppError::PasskeyRefused);
        }
        let credential = self
            .verifier
            .finish_registration(&state, answer)?
            .ok_or(AppError::PasskeyRefused)?;
        let event = event(Some(member), AuditAction::PasskeyRegistered, now);
        let session = self.tokens.hash(session);
        let registered = self.store.register(member, session, name, credential, event).await?;
        registered.then_some(()).ok_or(AppError::Conflict)
    }

    /// Starts a sign-in that expires in 5 minutes. The authenticator tells which member signs in.
    ///
    /// # Errors
    ///
    /// Returns a port's error.
    pub async fn start_sign_in(&self) -> Result<StartedPasskey, AppError> {
        self.start(PasskeyPurpose::SignIn, self.verifier.start_sign_in(&[])?)
            .await
    }

    /// Returns the token of a new web session of the passkey's member. Asks for no TOTP code, because the passkey
    /// proves both the device and the member.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unauthenticated` when the browser has no unexpired sign-in, the passkey is unknown or the
    /// answer fails a check, or a port's error.
    pub async fn finish_sign_in(&self, browser: &Token, answer: &str) -> Result<Token, AppError> {
        let now = self.clock.now();
        let attempt = self
            .store
            .take_attempt(self.tokens.hash(browser), now)
            .await?
            .filter(|attempt| attempt.purpose == PasskeyPurpose::SignIn)
            .ok_or(AppError::Unauthenticated)?;
        let passkey = self.claimed(answer).await?;
        let member = passkey.as_ref().map(|passkey| passkey.member);
        let session = self.tokens.generate();
        let signed_in = match passkey {
            Some(passkey) => self.sign_in(&passkey, &attempt.state, answer, &session, now).await?,
            None => false,
        };
        if !signed_in {
            self.audit.record(event(member, AuditAction::SignInFailed, now)).await?;
            return Err(AppError::Unauthenticated);
        }
        Ok(session)
    }

    /// # Errors
    ///
    /// Returns `AppError::NotFound` when the member has no such passkey, `AppError::Conflict` when the member has no
    /// other way to sign in, `AppError::LastMfa` when the member must have MFA and has no other, or the store's error.
    pub async fn remove(&self, member: MemberId, passkey: PasskeyId) -> Result<(), AppError> {
        let event = event(Some(member), AuditAction::PasskeyRemoved, self.clock.now());
        match self.store.remove(member, passkey, self.others, event).await? {
            Removal::Removed => Ok(()),
            Removal::Unknown => Err(AppError::NotFound),
            Removal::LastSignIn => Err(AppError::Conflict),
            Removal::LastMfa => Err(AppError::LastMfa),
        }
    }

    /// Starts a re-authentication of the member that expires in 5 minutes.
    ///
    /// # Errors
    ///
    /// Returns `AppError::NotFound` when the member has no passkey, or a port's error.
    pub async fn start_reauthentication(&self, member: MemberId) -> Result<StartedPasskey, AppError> {
        let (_, registered) = self.store.registered(member).await?;
        if registered.is_empty() {
            return Err(AppError::NotFound);
        }
        let challenge = self.verifier.start_sign_in(&registered)?;
        self.start(PasskeyPurpose::Reauthentication { member }, challenge).await
    }

    /// Records that the member verified their identity in the session. Asks for no TOTP code, as `finish_sign_in`.
    ///
    /// # Errors
    ///
    /// Returns `AppError::PasskeyRefused` when the member has no unexpired re-authentication in this browser, the member
    /// has no such passkey or the answer fails a check, `AppError::Unauthenticated` when the session has ended, or a
    /// port's error.
    pub async fn finish_reauthentication(
        &self,
        member: MemberId,
        session: &Token,
        browser: &Token,
        answer: &str,
    ) -> Result<(), AppError> {
        let now = self.clock.now();
        let attempt = self
            .store
            .take_attempt(self.tokens.hash(browser), now)
            .await?
            .filter(|attempt| attempt.purpose == PasskeyPurpose::Reauthentication { member })
            .ok_or(AppError::PasskeyRefused)?;
        let passkey = self.claimed(answer).await?.filter(|passkey| passkey.member == member);
        let verified = match passkey {
            Some(passkey) => {
                self.reauthenticate(&passkey, &attempt.state, answer, session, now)
                    .await?
            }
            None => false,
        };
        if !verified {
            let failed = event(Some(member), AuditAction::ReauthenticationFailed, now);
            self.audit.record(failed).await?;
            return Err(AppError::PasskeyRefused);
        }
        Ok(())
    }

    async fn reauthenticate(
        &self,
        passkey: &StoredPasskey,
        state: &str,
        answer: &str,
        session: &Token,
        now: SystemTime,
    ) -> Result<bool, AppError> {
        let Some(uses) = self.verifier.finish_sign_in(state, answer, &passkey.credential)? else {
            return Ok(false);
        };
        let event = event(Some(passkey.member), AuditAction::ReauthenticationSucceeded, now);
        self.store
            .reauthenticate_with_passkey(passkey.member, passkey.id, uses, self.tokens.hash(session), event)
            .await
    }

    async fn start(&self, purpose: PasskeyPurpose, challenge: PasskeyChallenge) -> Result<StartedPasskey, AppError> {
        let now = self.clock.now();
        let browser = self.tokens.generate();
        let attempt = PasskeyAttempt {
            purpose,
            state: challenge.state,
            expires_at: now + PASSKEY_CHALLENGE_LIFETIME,
        };
        self.store
            .start_attempt(self.tokens.hash(&browser), attempt, now)
            .await?;
        Ok(StartedPasskey {
            browser,
            options: challenge.options,
        })
    }

    async fn claimed(&self, answer: &str) -> Result<Option<StoredPasskey>, AppError> {
        let Some(claim) = self.verifier.claim(answer) else {
            return Ok(None);
        };
        let passkey = self.store.find(&claim.credential_id).await?;
        Ok(passkey.filter(|passkey| passkey.member == claim.member))
    }

    async fn sign_in(
        &self,
        passkey: &StoredPasskey,
        state: &str,
        answer: &str,
        session: &Token,
        now: SystemTime,
    ) -> Result<bool, AppError> {
        let Some(uses) = self.verifier.finish_sign_in(state, answer, &passkey.credential)? else {
            return Ok(false);
        };
        let event = event(Some(passkey.member), AuditAction::SignInSucceeded, now);
        self.store
            .sign_in(passkey.id, uses, self.tokens.hash(session), event)
            .await
    }
}

#[cfg(test)]
pub(in crate::identity) mod tests;
