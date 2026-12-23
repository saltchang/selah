use std::sync::Arc;
use std::time::SystemTime;

use domain::audit::{AuditAction, AuditEvent};
use domain::identity::{
    DisplayName, Email, INVITATION_LIFETIME, Invitation, InvitationStatus, MailStatus, Member, Password, Token,
    TokenHash,
};
use domain::shared::{Actor, InvitationId, Locale, MemberId, Role};

use super::{Mailer, PasswordHasher, TokenSource, event};
use crate::clock::Clock;
use crate::error::{AppError, PortFuture};
use crate::idempotency::IdempotencyKey;
use crate::page::{Page, PageRequest};

pub struct NewInvitation<'a> {
    pub email: &'a Email,
    pub role: Role,
    pub expires_at: SystemTime,
    /// `Queued` also queues the job that mails the link.
    pub mail: MailStatus,
}

/// What a person shows to accept an invitation.
#[derive(Clone, Copy)]
pub enum InvitationClaim<'a> {
    Link(TokenHash),
    /// An email that a sign-in provider is authoritative for.
    Email(&'a Email),
}

/// Members and invitations. An invitation is open while it is `pending` and expires after the time of the call. The
/// store returns the stored status, so an expired invitation is still `pending` there. An email has at most one
/// invitation whose stored status is `pending`.
///
/// Each method that takes an event writes it to the activity log in the same transaction as its change, with the
/// invitation or the member it changes as the event's target, and changes nothing when it does not find that
/// invitation or member.
pub trait MemberStore: Send + Sync {
    /// Up to `count` members in ID order, starting after the member `after`.
    fn members(&self, after: Option<MemberId>, count: usize) -> PortFuture<'_, Vec<Member>>;
    /// Removes the member's TOTP, recovery codes and passkeys, and deletes the member's sessions. A client that uses a
    /// deleted session keeps its offline storage.
    fn reset_mfa(&self, member: MemberId, event: AuditEvent) -> PortFuture<'_, bool>;
    /// Up to `count` invitations, the newest first, starting after the invitation `after`.
    fn invitations(&self, after: Option<InvitationId>, count: usize) -> PortFuture<'_, Vec<Invitation>>;
    /// Stores an invitation without a link. Revokes the email's `pending` invitation, with an event of its own. When
    /// the event's member created an invitation with `key` in the last 24 hours, stores nothing and resolves to it.
    ///
    /// Fails with `AppError::Conflict` when a member has the email.
    fn invite<'a>(
        &'a self,
        invitation: NewInvitation<'a>,
        key: Option<&'a IdempotencyKey>,
        event: AuditEvent,
    ) -> PortFuture<'a, Invitation>;
    /// Revokes a `pending` invitation, also an expired one.
    fn revoke(&self, id: InvitationId, event: AuditEvent) -> PortFuture<'_, bool>;
    /// Removes the link of a `pending` invitation, also of an expired one, and sets its expiry and mail status.
    /// `Queued` also queues the job that mails a new link.
    fn renew(
        &self,
        id: InvitationId,
        expires_at: SystemTime,
        mail: MailStatus,
        event: AuditEvent,
    ) -> PortFuture<'_, bool>;
    /// Replaces the link of an open invitation, whose mail status becomes `NotSent`.
    fn replace_link(&self, id: InvitationId, link: TokenHash, event: AuditEvent) -> PortFuture<'_, bool>;
    /// Replaces the link of an open invitation whose mail status is `Queued`, and resolves to the recipient of the
    /// mail and the church's default locale.
    fn prepare_mail(
        &self,
        id: InvitationId,
        link: TokenHash,
        now: SystemTime,
    ) -> PortFuture<'_, Option<(Email, Locale)>>;
    /// Sets the mail status to `Sent` while the invitation still has this link.
    fn mark_mailed(&self, id: InvitationId, link: TokenHash) -> PortFuture<'_, ()>;
    /// The invitation that the link belongs to, whatever its status.
    fn invitation_of(&self, link: TokenHash) -> PortFuture<'_, Option<Invitation>>;
    /// Accepts the open invitation of the claim: stores a member with its email and role, and records that member as
    /// the event's member. Resolves to `None` when the claim has no open invitation.
    ///
    /// Fails with `AppError::Conflict` when a member has the email.
    fn accept<'a>(
        &'a self,
        claim: InvitationClaim<'a>,
        name: Option<&'a DisplayName>,
        password_hash: Option<&'a str>,
        event: AuditEvent,
    ) -> PortFuture<'a, Option<MemberId>>;
}

/// Whether the actor may read and change invitations and read emails (docs/architecture/security.md#角色與權限).
const fn may_administer_members(actor: &Actor) -> bool {
    matches!(actor.role, Role::Administrator)
}

/// The use cases of the member list and of invitations.
pub struct Membership {
    store: Arc<dyn MemberStore>,
    mailer: Option<Arc<dyn Mailer>>,
    tokens: Arc<dyn TokenSource>,
    hasher: Arc<dyn PasswordHasher>,
    clock: Arc<dyn Clock>,
}

impl Membership {
    /// Without a mailer, because the operator did not configure SMTP, every invitation shows that it was not mailed.
    #[must_use]
    pub fn new(
        store: Arc<dyn MemberStore>,
        mailer: Option<Arc<dyn Mailer>>,
        tokens: Arc<dyn TokenSource>,
        hasher: Arc<dyn PasswordHasher>,
        clock: Arc<dyn Clock>,
    ) -> Self {
        Self {
            store,
            mailer,
            tokens,
            hasher,
            clock,
        }
    }

    /// Lists members in the order they joined. Only an administrator sees their emails.
    ///
    /// # Errors
    ///
    /// Returns the store's error.
    pub async fn members(&self, actor: &Actor, request: PageRequest<MemberId>) -> Result<Page<Member>, AppError> {
        let rows = self.store.members(request.after, request.limit.get() + 1).await?;
        let shows_email = may_administer_members(actor);
        let visible = rows
            .into_iter()
            .map(|member| Member {
                email: member.email.filter(|_| shows_email),
                ..member
            })
            .collect();
        Ok(Page::from_lookahead(visible, request.limit))
    }

    /// Removes the MFA of another member and ends the member's sessions, so the member signs in another way and sets up
    /// MFA again. An administrator cannot reset their own MFA, because that would skip the proof that disabling TOTP
    /// asks for.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Forbidden` when the actor is not an administrator or is the member, `AppError::NotFound` when
    /// no member has the ID, or the store's error.
    pub async fn reset_mfa(&self, actor: &Actor, member: MemberId) -> Result<(), AppError> {
        let is_allowed = may_administer_members(actor) && actor.member != member;
        is_allowed.then_some(()).ok_or(AppError::Forbidden)?;
        let event = self.event_of(actor, AuditAction::MfaReset);
        found(self.store.reset_mfa(member, event).await?)
    }

    /// Lists invitations, the newest first.
    ///
    /// # Errors
    ///
    /// Returns `AppError::NotFound` when the actor is not an administrator, or the store's error.
    pub async fn invitations(
        &self,
        actor: &Actor,
        request: PageRequest<InvitationId>,
    ) -> Result<Page<Invitation>, AppError> {
        may_read_invitations(actor)?;
        let rows = self.store.invitations(request.after, request.limit.get() + 1).await?;
        let current = rows.into_iter().map(|invitation| self.current(invitation)).collect();
        Ok(Page::from_lookahead(current, request.limit))
    }

    /// Invites the person with the email, who gets a mail with a link. A pending invitation of the email is revoked.
    /// A request again with the same key returns the same invitation.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Forbidden` when the actor is not an administrator, `AppError::Conflict` when a member has
    /// the email, or the store's error.
    pub async fn invite(
        &self,
        actor: &Actor,
        email: &Email,
        role: Role,
        key: Option<&IdempotencyKey>,
    ) -> Result<Invitation, AppError> {
        may_administer_members(actor).then_some(()).ok_or(AppError::Forbidden)?;
        let event = self.event_of(actor, AuditAction::InvitationCreated);
        let invitation = NewInvitation {
            email,
            role,
            expires_at: event.occurred_at + INVITATION_LIFETIME,
            mail: self.next_mail(),
        };
        let stored = self.store.invite(invitation, key, event).await?;
        Ok(self.current(stored))
    }

    /// Revokes a pending or expired invitation, so its link stops working.
    ///
    /// # Errors
    ///
    /// Returns `AppError::NotFound` when the actor is not an administrator or no such invitation has the ID, or the
    /// store's error.
    pub async fn revoke(&self, actor: &Actor, id: InvitationId) -> Result<(), AppError> {
        may_read_invitations(actor)?;
        let event = self.event_of(actor, AuditAction::InvitationRevoked);
        found(self.store.revoke(id, event).await?)
    }

    /// Mails a new link for a pending or expired invitation. The earlier link stops working, and the invitation
    /// expires 7 days from now.
    ///
    /// # Errors
    ///
    /// Returns `AppError::NotFound` when the actor is not an administrator or no such invitation has the ID, or the
    /// store's error.
    pub async fn resend(&self, actor: &Actor, id: InvitationId) -> Result<(), AppError> {
        may_read_invitations(actor)?;
        let event = self.event_of(actor, AuditAction::InvitationResent);
        let expires_at = event.occurred_at + INVITATION_LIFETIME;
        found(self.store.renew(id, expires_at, self.next_mail(), event).await?)
    }

    /// Returns the token of a new link for a pending invitation, which the administrator hands over. The earlier link
    /// stops working, and the expiry stays the same.
    ///
    /// # Errors
    ///
    /// Returns `AppError::NotFound` when the actor is not an administrator or no such invitation has the ID, or the
    /// store's error.
    pub async fn create_link(&self, actor: &Actor, id: InvitationId) -> Result<Token, AppError> {
        may_read_invitations(actor)?;
        let link = self.tokens.generate();
        let event = self.event_of(actor, AuditAction::InvitationLinkCreated);
        found(self.store.replace_link(id, self.tokens.hash(&link), event).await?)?;
        Ok(link)
    }

    /// Mails a new link for the invitation when it is open and its mail is still queued. A later run replaces the
    /// link, so running it again after a failure sends a link that works.
    ///
    /// # Errors
    ///
    /// Returns `AppError::Unavailable` without a mailer, or the store's or the mailer's error.
    pub async fn send(&self, id: InvitationId) -> Result<(), AppError> {
        let mailer = self
            .mailer
            .as_ref()
            .ok_or_else(|| AppError::Unavailable("SMTP is not configured".to_owned()))?;
        let link = self.tokens.generate();
        let hash = self.tokens.hash(&link);
        let Some((email, locale)) = self.store.prepare_mail(id, hash, self.clock.now()).await? else {
            return Ok(());
        };
        mailer.send_invitation(&email, &link, locale).await?;
        self.store.mark_mailed(id, hash).await
    }

    /// The invitation that the link belongs to, also when it is accepted, expired or revoked.
    ///
    /// # Errors
    ///
    /// Returns `AppError::NotFound` when no invitation has the link, or the store's error.
    pub async fn held(&self, link: &Token) -> Result<Invitation, AppError> {
        let held = self.store.invitation_of(self.tokens.hash(link)).await?;
        held.map(|invitation| self.current(invitation))
            .ok_or(AppError::NotFound)
    }

    /// Accepts the pending invitation of the link: creates a member with its email and role, and with this name and
    /// password.
    ///
    /// # Errors
    ///
    /// Returns `AppError::NotFound` when no pending invitation has the link, `AppError::Conflict` when a member has
    /// the email, or a port's error.
    pub async fn accept(&self, link: &Token, name: &DisplayName, password: &Password) -> Result<(), AppError> {
        let is_pending = self.held(link).await?.status == InvitationStatus::Pending;
        found(is_pending)?;
        let password_hash = self.hasher.hash(password).await?;
        let claim = InvitationClaim::Link(self.tokens.hash(link));
        let event = event(None, AuditAction::InvitationAccepted, self.clock.now());
        let member = self
            .store
            .accept(claim, Some(name), Some(&password_hash), event)
            .await?;
        found(member.is_some())
    }

    fn event_of(&self, actor: &Actor, action: AuditAction) -> AuditEvent {
        event(Some(actor.member), action, self.clock.now())
    }

    const fn next_mail(&self) -> MailStatus {
        if self.mailer.is_some() {
            MailStatus::Queued
        } else {
            MailStatus::NotSent
        }
    }

    /// The invitation as it is now. A mail queued before the operator removed the SMTP configuration does not go out.
    fn current(&self, invitation: Invitation) -> Invitation {
        let mail = match invitation.mail {
            MailStatus::Queued => self.next_mail(),
            mail => mail,
        };
        Invitation {
            status: invitation.status.at(self.clock.now(), invitation.expires_at),
            mail,
            ..invitation
        }
    }
}

fn may_read_invitations(actor: &Actor) -> Result<(), AppError> {
    found(may_administer_members(actor))
}

fn found(is_found: bool) -> Result<(), AppError> {
    is_found.then_some(()).ok_or(AppError::NotFound)
}

#[cfg(test)]
pub(super) mod tests;
