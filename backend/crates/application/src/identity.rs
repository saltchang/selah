use std::sync::Arc;
use std::time::{Duration, SystemTime};

use domain::audit::{AuditAction, AuditEvent};
use domain::identity::{
    APP_AUTHORIZATION_LIFETIME, Client, CodeChallenge, CodeVerifier, Email, Password, Provider,
    SESSION_ABSOLUTE_TIMEOUT, SESSION_IDLE_TIMEOUT, SETUP_LINK_LIFETIME, Token, TokenHash,
};
use domain::shared::{Actor, MemberId};

use crate::audit::AuditLog;
use crate::clock::Clock;
use crate::error::{AppError, PortFuture};

pub mod membership;
pub mod passkey;
pub mod provider;
mod reauthentication;
mod sign_in_link;
mod throttle;
mod totp;

use provider::SignInAttempt;
pub use sign_in_link::{Mailer, SignInLinkStore, SignInLinks};
pub use throttle::Throttle;
pub use totp::{Enrolment, FinishedSignIn, NewSecret, Proof, Totp, TotpSecrets, TotpStatus, TotpStore};

/// What the store did with a member who passed the first factor of a web sign-in.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FirstFactor {
    /// It started a session.
    SignedIn,
    /// The member enabled TOTP, so it stored a pending sign-in, which `Totp::finish_sign_in` turns into a session.
    NeedsCode,
}

/// `token` belongs to a session or to a pending sign-in, as `next` tells.
#[derive(Debug, PartialEq, Eq)]
pub struct SignIn {
    pub token: Token,
    pub next: FirstFactor,
}

const SIGN_IN_FAILURE_LIMIT: usize = 5;
const SIGN_IN_FAILURE_WINDOW: Duration = Duration::from_mins(15);

/// The member of a valid session.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Session {
    pub actor: Actor,
    /// The member must have MFA and has none.
    pub needs_mfa: bool,
}

/// What a password sign-in checks for one email.
pub struct Credential {
    pub member: MemberId,
    pub password_hash: Option<String>,
}

/// How a signed-in member can verify their identity again.
pub struct VerificationMethods {
    pub email: Email,
    /// `None` when the member has no password, or must have MFA and only a passkey is one.
    pub password_hash: Option<String>,
    /// The member enabled TOTP, so the password needs a code.
    pub needs_code: bool,
    pub has_passkey: bool,
}

/// Each method that takes an event writes it to the activity log in the same transaction as its change.
pub trait IdentityStore: Send + Sync {
    /// The administrator with this email. Creates the member when no member has the email, and fails with
    /// `AppError::Forbidden` when the member of the email has another role.
    fn administrator<'a>(&'a self, email: &'a Email) -> PortFuture<'a, MemberId>;
    /// Removes the member's password, passkeys, TOTP, recovery codes, sessions, pending sign-ins, App authorization
    /// codes, linked provider accounts and earlier setup links, then stores `link` as the member's setup link.
    fn replace_credentials(
        &self,
        member: MemberId,
        link: TokenHash,
        expires_at: SystemTime,
        event: AuditEvent,
    ) -> PortFuture<'_, ()>;
    /// The member of a setup link that is unused and expires after `now`.
    fn setup_link_member(&self, link: TokenHash, now: SystemTime) -> PortFuture<'_, Option<MemberId>>;
    /// Marks the setup link used and stores the password hash. Resolves to `false`, and changes nothing, when the
    /// link is used or expired at the time of the event.
    fn set_password<'a>(&'a self, link: TokenHash, password_hash: &'a str, event: AuditEvent) -> PortFuture<'a, bool>;
    fn credential<'a>(&'a self, email: &'a Email) -> PortFuture<'a, Option<Credential>>;
    /// Starts a web session with the token and writes the event when the member has not enabled TOTP. Otherwise stores
    /// the token as a pending sign-in and writes no event. Fails with `AppError::PasskeyRequired`, and writes a failed
    /// sign-in, when the member must have MFA and only a passkey is one.
    fn sign_in(&self, member: MemberId, token: TokenHash, event: AuditEvent) -> PortFuture<'_, FirstFactor>;
    /// The member, with its role, of a session of the client that is not revoked, was created after `created_after` and
    /// was last used after `used_after`. Marks it used at `now`.
    fn touch_session(
        &self,
        session: TokenHash,
        client: Client,
        now: SystemTime,
        created_after: SystemTime,
        used_after: SystemTime,
    ) -> PortFuture<'_, Option<Session>>;
    /// Whether the session is revoked, so the device deletes its offline storage.
    fn session_revoked(&self, session: TokenHash) -> PortFuture<'_, bool>;
    fn end_session(&self, session: TokenHash, event: AuditEvent) -> PortFuture<'_, ()>;
    fn verification_methods(&self, member: MemberId) -> PortFuture<'_, VerificationMethods>;
    /// When the member last verified their identity in the session: at the sign-in or at a later re-authentication.
    fn authenticated_at(&self, session: TokenHash) -> PortFuture<'_, Option<SystemTime>>;
    /// Records that the member verified their identity in the session at the time of the event. Fails with
    /// `AppError::Unauthenticated`, and changes nothing, when the member's `session` has ended.
    fn reauthenticate(&self, member: MemberId, session: TokenHash, event: AuditEvent) -> PortFuture<'_, ()>;
    /// Stores an App authorization code of the member for the code challenge, with the authentication time of the
    /// member's `session`. Fails with `AppError::Unauthenticated`, and stores nothing, when the session has ended.
    fn authorize_app(
        &self,
        code: TokenHash,
        member: MemberId,
        session: TokenHash,
        challenge: CodeChallenge,
        expires_at: SystemTime,
    ) -> PortFuture<'_, ()>;
    /// Removes the App authorization code. Starts an App session of its member, and writes a successful sign-in, when the
    /// code expires after `now` and has the challenge. The session takes over the authentication time of the code.
    /// Resolves to whether the session started.
    fn use_app_authorization(
        &self,
        code: TokenHash,
        challenge: CodeChallenge,
        session: TokenHash,
        now: SystemTime,
    ) -> PortFuture<'_, bool>;
    /// Removes the App authorization code. When the code belongs to the member, expires at a later time than the event
    /// and has the challenge, the member's App `session` takes over the authentication time of the code, unless its own
    /// is later. Resolves to whether it did. Fails with `AppError::Unauthenticated`, and changes nothing, when the
    /// session has ended.
    fn reauthenticate_app(
        &self,
        code: TokenHash,
        challenge: CodeChallenge,
        member: MemberId,
        session: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, bool>;
    /// Stores the browser's attempt and deletes every attempt that expired before `now`.
    fn start_provider_attempt(&self, browser: TokenHash, attempt: SignInAttempt, now: SystemTime)
    -> PortFuture<'_, ()>;
    /// Deletes the browser's attempt, and returns it when it expires after `now`.
    fn take_provider_attempt(&self, browser: TokenHash, now: SystemTime) -> PortFuture<'_, Option<SignInAttempt>>;
    /// The member that the provider's subject is linked to.
    fn linked_member<'a>(&'a self, provider: Provider, subject: &'a str) -> PortFuture<'a, Option<MemberId>>;
    /// Links the provider's subject to the member. Does nothing when the subject is already linked.
    fn link<'a>(
        &'a self,
        member: MemberId,
        provider: Provider,
        subject: &'a str,
        event: AuditEvent,
    ) -> PortFuture<'a, ()>;
}

pub trait TokenSource: Send + Sync {
    /// A new token of 256 random bits.
    fn generate(&self) -> Token;
    fn hash(&self, token: &Token) -> TokenHash;
    /// The `S256` code challenge of the verifier.
    fn challenge(&self, verifier: &CodeVerifier) -> CodeChallenge;
}

pub trait PasswordHasher: Send + Sync {
    fn hash<'a>(&'a self, password: &'a Password) -> PortFuture<'a, String>;
    /// Whether the password matches the hash. Without a hash it resolves to `false` after the same work, so the
    /// response time does not tell whether a member has the email.
    fn verify<'a>(&'a self, password: &'a Password, hash: Option<&'a str>) -> PortFuture<'a, bool>;
}

/// The use cases of password sign-in, with the ports they call.
pub struct Identity {
    store: Arc<dyn IdentityStore>,
    audit: Arc<dyn AuditLog>,
    tokens: Arc<dyn TokenSource>,
    hasher: Arc<dyn PasswordHasher>,
    clock: Arc<dyn Clock>,
    throttle: Throttle<Email>,
}

impl Identity {
    #[must_use]
    pub fn new(
        store: Arc<dyn IdentityStore>,
        audit: Arc<dyn AuditLog>,
        tokens: Arc<dyn TokenSource>,
        hasher: Arc<dyn PasswordHasher>,
        clock: Arc<dyn Clock>,
    ) -> Self {
        Self {
            store,
            audit,
            tokens,
            hasher,
            clock,
            throttle: Throttle::new(SIGN_IN_FAILURE_LIMIT, SIGN_IN_FAILURE_WINDOW),
        }
    }

    /// Returns the token of a new setup link for the administrator with this email, who then has no password and no
    /// session. Creates the administrator when no member has the email.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Forbidden` when a member of another role has the email, or the store's error.
    pub async fn create_admin(&self, email: &Email) -> Result<Token, AppError> {
        let now = self.clock.now();
        let member = self.store.administrator(email).await?;
        let link = self.tokens.generate();
        let event = event(Some(member), AuditAction::SetupLinkCreated, now);
        self.store
            .replace_credentials(member, self.tokens.hash(&link), now + SETUP_LINK_LIFETIME, event)
            .await?;
        Ok(link)
    }

    /// Sets the password of the member that the setup link belongs to, and uses the link up.
    ///
    /// # Errors
    ///
    /// Returns `AppError::NotFound` when the link is unknown, used or older than 30 minutes, or a port's error.
    pub async fn set_password(&self, link: &Token, password: &Password) -> Result<(), AppError> {
        let now = self.clock.now();
        let link = self.tokens.hash(link);
        let member = self
            .store
            .setup_link_member(link, now)
            .await?
            .ok_or(AppError::NotFound)?;
        let password_hash = self.hasher.hash(password).await?;
        let event = event(Some(member), AuditAction::PasswordSet, now);
        let was_set = self.store.set_password(link, &password_hash, event).await?;
        was_set.then_some(()).ok_or(AppError::NotFound)
    }

    /// Starts a session, or a pending sign-in for a member who enabled TOTP, when the password matches the email's
    /// member.
    ///
    /// # Errors
    ///
    /// Returns `AppError::RateLimited` after 5 failures of the email in 15 minutes, `AppError::Unauthenticated` when
    /// the email and password do not match, `AppError::PasskeyRequired` when the member must sign in with a passkey, or
    /// a port's error.
    pub async fn sign_in(&self, email: &Email, password: &Password) -> Result<SignIn, AppError> {
        let now = self.clock.now();
        self.throttle.admit(email, now).map_err(AppError::RateLimited)?;
        let credential = self.store.credential(email).await?;
        let known = credential.as_ref().map(|credential| credential.member);
        let password_hash = credential
            .as_ref()
            .and_then(|credential| credential.password_hash.as_deref());
        let matches = self.hasher.verify(password, password_hash).await?;
        let Some(member) = known.filter(|_| matches) else {
            self.audit.record(event(known, AuditAction::SignInFailed, now)).await?;
            return Err(AppError::Unauthenticated);
        };
        let token = self.tokens.generate();
        let event = event(Some(member), AuditAction::SignInSucceeded, now);
        let next = self.store.sign_in(member, self.tokens.hash(&token), event).await?;
        self.throttle.forgive(email, now);
        Ok(SignIn { token, next })
    }

    /// Returns a single-use App authorization code for the member of the web session. The code is valid for 5
    /// minutes with the verifier of the code challenge.
    ///
    /// # Errors
    ///
    /// Returns the errors of `authenticate` for the web session.
    pub async fn authorize_app(&self, session: &Token, challenge: CodeChallenge) -> Result<Token, AppError> {
        let member = self.authenticate(session, Client::Web).await?.member;
        let code = self.tokens.generate();
        let expires_at = self.clock.now() + APP_AUTHORIZATION_LIFETIME;
        self.store
            .authorize_app(
                self.tokens.hash(&code),
                member,
                self.tokens.hash(session),
                challenge,
                expires_at,
            )
            .await?;
        Ok(code)
    }

    /// Uses the App authorization code up and returns the token of a new App session when the verifier matches the
    /// code challenge.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unauthenticated` when the code is unknown, used or expired, or the verifier does not match,
    /// or the store's error.
    pub async fn start_app_session(&self, code: &Token, verifier: &CodeVerifier) -> Result<Token, AppError> {
        let session = self.tokens.generate();
        let started = self
            .store
            .use_app_authorization(
                self.tokens.hash(code),
                self.tokens.challenge(verifier),
                self.tokens.hash(&session),
                self.clock.now(),
            )
            .await?;
        started.then_some(session).ok_or(AppError::Unauthenticated)
    }

    /// The member, with its role, of a session of the client that was used in the last 30 days and created in the last
    /// 90 days.
    ///
    /// # Errors
    ///
    /// Returns `AppError::MfaRequired` when the member must set up MFA first, or the errors of
    /// `authenticate_without_mfa`.
    pub async fn authenticate(&self, session: &Token, client: Client) -> Result<Actor, AppError> {
        let session = self.session(session, client).await?;
        (!session.needs_mfa)
            .then_some(session.actor)
            .ok_or(AppError::MfaRequired)
    }

    /// As `authenticate`, but also for a member who must set up MFA first. Only the operations that set it up, and the
    /// sign-out, use it.
    ///
    /// # Errors
    ///
    /// Returns `AppError::SessionRevoked` when the session with the token is revoked, `AppError::Unauthenticated` when
    /// no such session has the token, or the store's error.
    pub async fn authenticate_without_mfa(&self, session: &Token, client: Client) -> Result<Actor, AppError> {
        Ok(self.session(session, client).await?.actor)
    }

    async fn session(&self, session: &Token, client: Client) -> Result<Session, AppError> {
        let now = self.clock.now();
        let hash = self.tokens.hash(session);
        let found = self
            .store
            .touch_session(
                hash,
                client,
                now,
                now - SESSION_ABSOLUTE_TIMEOUT,
                now - SESSION_IDLE_TIMEOUT,
            )
            .await?;
        match found {
            Some(session) => Ok(session),
            None if self.store.session_revoked(hash).await? => Err(AppError::SessionRevoked),
            None => Err(AppError::Unauthenticated),
        }
    }

    /// Ends the web session, so its token no longer authenticates.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unauthenticated` when no valid web session has the token, or the store's error.
    pub async fn sign_out(&self, session: &Token, client: Client) -> Result<(), AppError> {
        let member = self.authenticate_without_mfa(session, client).await?.member;
        let event = event(Some(member), AuditAction::SignedOut, self.clock.now());
        self.store.end_session(self.tokens.hash(session), event).await
    }
}

const fn event(member: Option<MemberId>, action: AuditAction, occurred_at: SystemTime) -> AuditEvent {
    AuditEvent {
        member,
        action,
        occurred_at,
    }
}

#[cfg(test)]
pub(crate) mod tests;
