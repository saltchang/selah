use std::sync::Arc;
use std::time::SystemTime;

use domain::audit::AuditAction;
use domain::identity::{DisplayName, Email, Provider, SIGN_IN_ATTEMPT_LIFETIME, Token};
use domain::shared::MemberId;

use super::membership::{InvitationClaim, MemberStore};
use super::{IdentityStore, SignIn, TokenSource, event};
use crate::audit::AuditLog;
use crate::clock::Clock;
use crate::error::{AppError, PortFuture};

/// A sign-in that a browser started at a provider and has not finished.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SignInAttempt {
    pub provider: Provider,
    pub state: String,
    pub nonce: String,
    pub verifier: String,
    pub expires_at: SystemTime,
}

/// The claims of an ID token whose signature, issuer, audience and expiry the provider adapter checked.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProviderAccount {
    pub subject: String,
    pub email: Option<String>,
    pub email_verified: bool,
    pub name: Option<String>,
    /// The Google Workspace domain of the account (`hd`).
    pub hosted_domain: Option<String>,
    pub nonce: Option<String>,
}

impl ProviderAccount {
    /// The email when Google is authoritative for it: a Gmail address, or a verified email with `hd`. For other
    /// emails the owner can change after Google verified them:
    /// <https://developers.google.com/identity/gsi/web/guides/verify-google-id-token>
    fn authoritative_email(&self) -> Option<Email> {
        let email = Email::parse(self.email.as_deref()?).ok()?;
        let workspace = self.email_verified && self.hosted_domain.is_some();
        (email.as_str().ends_with("@gmail.com") || workspace).then_some(email)
    }
}

/// An `OpenID` Connect provider.
pub trait OpenIdProvider: Send + Sync {
    /// The URL that sends the browser to the provider, with `state`, `nonce` and the PKCE challenge of `verifier`.
    fn authorization_url<'a>(&'a self, state: &'a str, nonce: &'a str, verifier: &'a str) -> PortFuture<'a, String>;
    /// Exchanges the code for an ID token and checks the token's signature, issuer, audience and expiry. Resolves to
    /// `None` when the provider refuses the code or the ID token fails a check.
    fn redeem<'a>(&'a self, code: &'a str, verifier: &'a str) -> PortFuture<'a, Option<ProviderAccount>>;
}

/// The token that binds a new attempt to the browser that started it, and the URL that sends the browser to the
/// provider.
pub struct Started {
    pub browser: Token,
    pub url: String,
}

/// The use cases of signing in with one provider.
pub struct ProviderSignIn {
    provider: Provider,
    client: Arc<dyn OpenIdProvider>,
    store: Arc<dyn IdentityStore>,
    members: Arc<dyn MemberStore>,
    audit: Arc<dyn AuditLog>,
    tokens: Arc<dyn TokenSource>,
    clock: Arc<dyn Clock>,
}

impl ProviderSignIn {
    #[must_use]
    pub fn new(
        provider: Provider,
        client: Arc<dyn OpenIdProvider>,
        store: Arc<dyn IdentityStore>,
        members: Arc<dyn MemberStore>,
        audit: Arc<dyn AuditLog>,
        tokens: Arc<dyn TokenSource>,
        clock: Arc<dyn Clock>,
    ) -> Self {
        Self {
            provider,
            client,
            store,
            members,
            audit,
            tokens,
            clock,
        }
    }

    #[must_use]
    pub const fn provider(&self) -> Provider {
        self.provider
    }

    /// Starts an attempt that expires in 10 minutes.
    ///
    /// # Errors
    ///
    /// Returns the provider's or the store's error.
    pub async fn start(&self) -> Result<Started, AppError> {
        let now = self.clock.now();
        let [browser, state, nonce, verifier] = [(); 4].map(|()| self.tokens.generate());
        let url = self
            .client
            .authorization_url(state.expose(), nonce.expose(), verifier.expose())
            .await?;
        let attempt = SignInAttempt {
            provider: self.provider,
            state: state.expose().to_owned(),
            nonce: nonce.expose().to_owned(),
            verifier: verifier.expose().to_owned(),
            expires_at: now + SIGN_IN_ATTEMPT_LIFETIME,
        };
        self.store
            .start_provider_attempt(self.tokens.hash(&browser), attempt, now)
            .await?;
        Ok(Started { browser, url })
    }

    /// Ends the browser's attempt and starts a session, or a pending sign-in for a member who enabled TOTP, for the
    /// member that the provider account belongs to. The first time, when Google is authoritative for the account's
    /// email, links the account to the member with the email, or accepts the email's pending invitation and links the
    /// account to the new member.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unauthenticated` when the browser has no unexpired attempt with this state, the provider
    /// refuses the code, the nonce differs, or the account and its authoritative email have neither a member nor a
    /// pending invitation; `AppError::PasskeyRequired` when the member must sign in with a passkey; or a port's error.
    pub async fn finish(&self, browser: Option<&Token>, state: &str, code: &str) -> Result<SignIn, AppError> {
        let now = self.clock.now();
        let attempt = match browser {
            Some(browser) => self.store.take_provider_attempt(self.tokens.hash(browser), now).await?,
            None => None,
        };
        let attempt = attempt
            .filter(|attempt| attempt.provider == self.provider && attempt.state == state)
            .ok_or(AppError::Unauthenticated)?;
        let Some(member) = self.member_of(&attempt, code, now).await? else {
            self.audit.record(event(None, AuditAction::SignInFailed, now)).await?;
            return Err(AppError::Unauthenticated);
        };
        let token = self.tokens.generate();
        let event = event(Some(member), AuditAction::SignInSucceeded, now);
        let next = self.store.sign_in(member, self.tokens.hash(&token), event).await?;
        Ok(SignIn { token, next })
    }

    async fn member_of(
        &self,
        attempt: &SignInAttempt,
        code: &str,
        now: SystemTime,
    ) -> Result<Option<MemberId>, AppError> {
        let account = self.client.redeem(code, &attempt.verifier).await?;
        let Some(account) = account.filter(|account| account.nonce.as_deref() == Some(attempt.nonce.as_str())) else {
            return Ok(None);
        };
        if let Some(member) = self.store.linked_member(self.provider, &account.subject).await? {
            return Ok(Some(member));
        }
        let Some(email) = account.authoritative_email() else {
            return Ok(None);
        };
        let known = self.store.credential(&email).await?.map(|credential| credential.member);
        let member = match known {
            Some(member) => Some(member),
            None => self.accept_invitation(&email, account.name.as_deref(), now).await?,
        };
        let Some(member) = member else { return Ok(None) };
        let event = event(Some(member), AuditAction::ExternalIdentityLinked, now);
        self.store.link(member, self.provider, &account.subject, event).await?;
        Ok(Some(member))
    }

    /// Accepts the email's pending invitation without a password. The member has no name when the provider gives none
    /// that is valid.
    async fn accept_invitation(
        &self,
        email: &Email,
        name: Option<&str>,
        now: SystemTime,
    ) -> Result<Option<MemberId>, AppError> {
        let name = name.and_then(|name| DisplayName::parse(name).ok());
        let event = event(None, AuditAction::InvitationAccepted, now);
        self.members
            .accept(InvitationClaim::Email(email), name.as_ref(), None, event)
            .await
    }
}

#[cfg(test)]
mod tests;
