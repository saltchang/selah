use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, SystemTime};

use domain::audit::{AuditAction, AuditEvent};
use domain::identity::{
    Email, Password, Provider, SESSION_ABSOLUTE_TIMEOUT, SESSION_IDLE_TIMEOUT, SETUP_LINK_LIFETIME, Token, TokenHash,
};
use domain::shared::MemberId;

use crate::audit::AuditLog;
use crate::clock::Clock;
use crate::error::{AppError, PortFuture};

pub mod provider;

use provider::SignInAttempt;

const SIGN_IN_FAILURE_LIMIT: usize = 5;
const SIGN_IN_FAILURE_WINDOW: Duration = Duration::from_mins(15);

/// What a password sign-in checks for one email.
pub struct Credential {
    pub member: MemberId,
    pub password_hash: Option<String>,
}

/// Each method that takes an event writes it to the activity log in the same transaction as its change.
pub trait IdentityStore: Send + Sync {
    /// The administrator with this email. Creates the member when no member has the email.
    // shortcut: every member is an administrator; refuse the email of another role once a second role exists.
    fn administrator<'a>(&'a self, email: &'a Email) -> PortFuture<'a, MemberId>;
    /// Removes the member's password, sessions and earlier setup links, then stores `link` as the member's setup link.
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
    /// Stores a session created at the time of the event.
    fn start_session(&self, member: MemberId, session: TokenHash, event: AuditEvent) -> PortFuture<'_, ()>;
    /// The member of a session created after `created_after` and last used after `used_after`. Marks it used at `now`.
    fn touch_session(
        &self,
        session: TokenHash,
        now: SystemTime,
        created_after: SystemTime,
        used_after: SystemTime,
    ) -> PortFuture<'_, Option<MemberId>>;
    fn end_session(&self, session: TokenHash, event: AuditEvent) -> PortFuture<'_, ()>;
    /// Stores the browser's attempt and deletes every attempt that expired before `now`.
    fn start_attempt(&self, browser: TokenHash, attempt: SignInAttempt, now: SystemTime) -> PortFuture<'_, ()>;
    /// Deletes the browser's attempt, and returns it when it expires after `now`.
    fn take_attempt(&self, browser: TokenHash, now: SystemTime) -> PortFuture<'_, Option<SignInAttempt>>;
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
}

pub trait PasswordHasher: Send + Sync {
    fn hash<'a>(&'a self, password: &'a Password) -> PortFuture<'a, String>;
    /// Whether the password matches the hash. Without a hash it resolves to `false` after the same work, so the
    /// response time does not tell whether a member has the email.
    fn verify<'a>(&'a self, password: &'a Password, hash: Option<&'a str>) -> PortFuture<'a, bool>;
}

/// Counts the password sign-ins of each email that failed or are in progress: at most 5 in 15 minutes.
// shortcut: kept in memory, so a second API server counts on its own (operations.md#發行與部署 rule 5); no limit per client IP yet.
#[derive(Default)]
struct SignInThrottle {
    tries: Mutex<HashMap<Email, VecDeque<SystemTime>>>,
}

impl SignInThrottle {
    /// Counts one try of the email, or returns how long the email must wait.
    fn admit(&self, email: &Email, now: SystemTime) -> Result<(), Duration> {
        let mut tries = self.tries.lock().unwrap_or_else(PoisonError::into_inner);
        let age = |at: &SystemTime| now.duration_since(*at).unwrap_or_default();
        tries.retain(|_, times| {
            times.retain(|at| age(at) < SIGN_IN_FAILURE_WINDOW);
            !times.is_empty()
        });
        let times = tries.entry(email.clone()).or_default();
        if times.len() < SIGN_IN_FAILURE_LIMIT {
            times.push_back(now);
            return Ok(());
        }
        Err(times.front().map_or(SIGN_IN_FAILURE_WINDOW, |oldest| {
            SIGN_IN_FAILURE_WINDOW.saturating_sub(age(oldest))
        }))
    }

    /// Stops counting the try admitted at `at`, because it succeeded.
    fn forgive(&self, email: &Email, at: SystemTime) {
        let mut tries = self.tries.lock().unwrap_or_else(PoisonError::into_inner);
        let Some(times) = tries.get_mut(email) else { return };
        if let Some(index) = times.iter().position(|time| *time == at) {
            times.remove(index);
        }
    }
}

/// The use cases of password sign-in, with the ports they call.
pub struct Identity {
    store: Arc<dyn IdentityStore>,
    audit: Arc<dyn AuditLog>,
    tokens: Arc<dyn TokenSource>,
    hasher: Arc<dyn PasswordHasher>,
    clock: Arc<dyn Clock>,
    throttle: SignInThrottle,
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
            throttle: SignInThrottle::default(),
        }
    }

    /// Returns the token of a new setup link for the administrator with this email, who then has no password and no
    /// session. Creates the administrator when no member has the email.
    ///
    /// # Errors
    ///
    /// Returns the store's error.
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

    /// Returns the token of a new session when the password matches the email's member.
    ///
    /// # Errors
    ///
    /// Returns `AppError::RateLimited` after 5 failures of the email in 15 minutes, `AppError::Unauthenticated` when
    /// the email and password do not match, or a port's error.
    pub async fn sign_in(&self, email: &Email, password: &Password) -> Result<Token, AppError> {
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
        let session = self.tokens.generate();
        let event = event(Some(member), AuditAction::SignInSucceeded, now);
        self.store
            .start_session(member, self.tokens.hash(&session), event)
            .await?;
        self.throttle.forgive(email, now);
        Ok(session)
    }

    /// The member of a session that was used in the last 30 days and created in the last 90 days.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unauthenticated` when no such session has the token, or the store's error.
    pub async fn authenticate(&self, session: &Token) -> Result<MemberId, AppError> {
        let now = self.clock.now();
        self.store
            .touch_session(
                self.tokens.hash(session),
                now,
                now - SESSION_ABSOLUTE_TIMEOUT,
                now - SESSION_IDLE_TIMEOUT,
            )
            .await?
            .ok_or(AppError::Unauthenticated)
    }

    /// Ends the session, so its token no longer authenticates.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unauthenticated` when no valid session has the token, or the store's error.
    pub async fn sign_out(&self, session: &Token) -> Result<(), AppError> {
        let member = self.authenticate(session).await?;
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
mod tests;
