use std::sync::Arc;
use std::time::{Duration, SystemTime};

use domain::audit::{AuditAction, AuditEvent};
use domain::identity::{Email, SIGN_IN_ATTEMPT_LIFETIME, Token, TokenHash};
use domain::shared::{Locale, MemberId, SignInAttemptId};

use super::throttle::Throttle;
use super::{FirstFactor, SignIn, TokenSource, event};
use crate::clock::Clock;
use crate::error::{AppError, PortFuture};

const REQUEST_LIMIT: usize = 5;
const REQUEST_WINDOW: Duration = Duration::from_hours(1);

/// A sign-in attempt is bound to the browser that started it by `browser`, the hash of the token in that browser's
/// cookie. The method that takes an event writes it to the activity log in the same transaction as its change.
pub trait SignInLinkStore: Send + Sync {
    /// Stores an attempt for the email and queues the job that sends its sign-in link, in one transaction.
    fn start_attempt<'a>(&'a self, browser: TokenHash, email: &'a Email, expires_at: SystemTime) -> PortFuture<'a, ()>;
    /// The attempt's email when a member has it and the attempt is unused and expires after `now`.
    fn recipient(&self, attempt: SignInAttemptId, now: SystemTime) -> PortFuture<'_, Option<Email>>;
    /// Stores the hash of the attempt's sign-in link in place of an earlier one.
    fn set_link(&self, attempt: SignInAttemptId, link: TokenHash) -> PortFuture<'_, ()>;
    /// The member of the attempt that the browser started and the link belongs to, while it is unused and expires
    /// after `now`.
    fn link_member(&self, browser: TokenHash, link: TokenHash, now: SystemTime) -> PortFuture<'_, Option<MemberId>>;
    /// Marks that attempt used and does what `IdentityStore::sign_in` does for the event's member. Resolves to
    /// `None`, and changes nothing, when the attempt is used or expired at that time.
    fn use_link(
        &self,
        browser: TokenHash,
        link: TokenHash,
        token: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, Option<FirstFactor>>;
}

pub trait Mailer: Send + Sync {
    fn send_sign_in_link<'a>(&'a self, to: &'a Email, link: &'a Token) -> PortFuture<'a, ()>;
    fn send_invitation<'a>(&'a self, to: &'a Email, link: &'a Token, locale: Locale) -> PortFuture<'a, ()>;
}

/// The use cases of signing in with a link sent by email. They exist only when the operator configures SMTP.
pub struct SignInLinks {
    store: Arc<dyn SignInLinkStore>,
    mailer: Arc<dyn Mailer>,
    tokens: Arc<dyn TokenSource>,
    clock: Arc<dyn Clock>,
    throttle: Throttle<Email>,
}

impl SignInLinks {
    #[must_use]
    pub fn new(
        store: Arc<dyn SignInLinkStore>,
        mailer: Arc<dyn Mailer>,
        tokens: Arc<dyn TokenSource>,
        clock: Arc<dyn Clock>,
    ) -> Self {
        Self {
            store,
            mailer,
            tokens,
            clock,
            throttle: Throttle::new(REQUEST_LIMIT, REQUEST_WINDOW),
        }
    }

    /// Starts a sign-in attempt and queues the job that mails its link, and returns the token the browser keeps.
    /// It does the same work whether a member has the email or not, so the answer does not tell.
    ///
    /// # Errors
    ///
    /// Returns `AppError::RateLimited` after 5 requests of the email in an hour, or the store's error.
    pub async fn request(&self, email: &Email) -> Result<Token, AppError> {
        let now = self.clock.now();
        self.throttle.admit(email, now).map_err(AppError::RateLimited)?;
        let browser = self.tokens.generate();
        self.store
            .start_attempt(self.tokens.hash(&browser), email, now + SIGN_IN_ATTEMPT_LIFETIME)
            .await?;
        Ok(browser)
    }

    /// Mails a new link for the attempt when a member has its email and it is still open. A later run replaces the
    /// link, so running it again after a failure sends a link that works.
    ///
    /// # Errors
    ///
    /// Returns the store's or the mailer's error.
    pub async fn send(&self, attempt: SignInAttemptId) -> Result<(), AppError> {
        let Some(email) = self.store.recipient(attempt, self.clock.now()).await? else {
            return Ok(());
        };
        let link = self.tokens.generate();
        self.store.set_link(attempt, self.tokens.hash(&link)).await?;
        self.mailer.send_sign_in_link(&email, &link).await
    }

    /// Starts a session, or a pending sign-in for a member who enabled TOTP, when the link belongs to an open attempt
    /// that this browser started.
    ///
    /// # Errors
    ///
    /// Returns `AppError::NotFound` when the link is unknown, used, older than 10 minutes or from another browser,
    /// or the store's error.
    pub async fn sign_in(&self, browser: &Token, link: &Token) -> Result<SignIn, AppError> {
        let now = self.clock.now();
        let (browser, link) = (self.tokens.hash(browser), self.tokens.hash(link));
        let member = self
            .store
            .link_member(browser, link, now)
            .await?
            .ok_or(AppError::NotFound)?;
        let token = self.tokens.generate();
        let event = event(Some(member), AuditAction::SignInSucceeded, now);
        let next = self
            .store
            .use_link(browser, link, self.tokens.hash(&token), event)
            .await?
            .ok_or(AppError::NotFound)?;
        Ok(SignIn { token, next })
    }
}

#[cfg(test)]
mod tests;
