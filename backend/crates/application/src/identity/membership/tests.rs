use std::sync::Mutex;

use uuid::Uuid;

use super::*;
use crate::identity::IdentityStore;
use crate::identity::tests::{InMemory, MINUTE, State, email, member_id, right};
use crate::page::Limit;
use crate::tests::block_on;

const ADMIN: Actor = actor(Role::Administrator);

const fn actor(role: Role) -> Actor {
    Actor {
        member: MemberId::new(Uuid::from_u128(1)),
        role,
    }
}

const fn invitation_id(index: usize) -> InvitationId {
    InvitationId::new(Uuid::from_u128(index as u128 + 1))
}

fn guest() -> Email {
    Email::parse("guest@example.org").unwrap()
}

fn name() -> DisplayName {
    DisplayName::parse("Guest").unwrap()
}

/// An invitation as the in-memory store keeps it.
pub(in crate::identity) struct Stored {
    invitation: Invitation,
    link: Option<TokenHash>,
    key: Option<IdempotencyKey>,
}

impl State {
    fn has_member(&self, email: &Email) -> bool {
        self.members.iter().any(|(known, _)| known == email)
    }

    fn change_invitation(
        &mut self,
        matches: impl Fn(&Stored) -> bool,
        event: AuditEvent,
        change: impl FnOnce(&mut Stored),
    ) -> bool {
        let found = self
            .invitations
            .iter_mut()
            .find(|stored| stored.invitation.status == InvitationStatus::Pending && matches(stored));
        let Some(stored) = found else {
            return false;
        };
        change(stored);
        self.events.push((event.member, event.action));
        true
    }
}

impl MemberStore for InMemory {
    fn members(&self, after: Option<MemberId>, count: usize) -> PortFuture<'_, Vec<Member>> {
        self.respond(move |state| {
            let members = state.members.iter().enumerate().map(|(index, (email, _))| Member {
                id: member_id(index),
                display_name: None,
                email: Some(email.clone()),
                role: Role::Administrator,
            });
            members
                .filter(|member| after.is_none_or(|after| member.id > after))
                .take(count)
                .collect()
        })
    }

    fn reset_mfa(&self, member: MemberId, event: AuditEvent) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            let is_found = (0..state.members.len()).any(|index| member_id(index) == member);
            if is_found {
                state.events.push((event.member, event.action));
            }
            is_found
        })
    }

    fn invitations(&self, after: Option<InvitationId>, count: usize) -> PortFuture<'_, Vec<Invitation>> {
        self.respond(move |state| {
            let newest_first = state.invitations.iter().rev().map(|stored| stored.invitation.clone());
            newest_first
                .filter(|invitation| after.is_none_or(|after| invitation.id < after))
                .take(count)
                .collect()
        })
    }

    fn invite<'a>(
        &'a self,
        new: NewInvitation<'a>,
        key: Option<&'a IdempotencyKey>,
        event: AuditEvent,
    ) -> PortFuture<'a, Invitation> {
        let invited = self.respond(move |state| {
            let first = state
                .invitations
                .iter()
                .find(|stored| key.is_some() && stored.key.as_ref() == key);
            if let Some(first) = first {
                return Ok(first.invitation.clone());
            }
            if state.has_member(new.email) {
                return Err(AppError::Conflict);
            }
            let revoked = AuditEvent {
                action: AuditAction::InvitationRevoked,
                ..event
            };
            state.change_invitation(
                |stored| stored.invitation.email == *new.email,
                revoked,
                |stored| stored.invitation.status = InvitationStatus::Revoked,
            );
            let invitation = Invitation {
                id: invitation_id(state.invitations.len()),
                email: new.email.clone(),
                role: new.role,
                status: InvitationStatus::Pending,
                expires_at: new.expires_at,
                mail: new.mail,
            };
            state.invitations.push(Stored {
                invitation: invitation.clone(),
                link: None,
                key: key.cloned(),
            });
            state.events.push((event.member, event.action));
            Ok(invitation)
        });
        Box::pin(async move { invited.await? })
    }

    fn revoke(&self, id: InvitationId, event: AuditEvent) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            state.change_invitation(
                |stored| stored.invitation.id == id,
                event,
                |stored| stored.invitation.status = InvitationStatus::Revoked,
            )
        })
    }

    fn renew(
        &self,
        id: InvitationId,
        expires_at: SystemTime,
        mail: MailStatus,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            state.change_invitation(
                |stored| stored.invitation.id == id,
                event,
                |stored| {
                    stored.link = None;
                    stored.invitation.expires_at = expires_at;
                    stored.invitation.mail = mail;
                },
            )
        })
    }

    fn replace_link(&self, id: InvitationId, link: TokenHash, event: AuditEvent) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            state.change_invitation(
                |stored| stored.invitation.id == id && stored.invitation.expires_at > event.occurred_at,
                event,
                |stored| {
                    stored.link = Some(link);
                    stored.invitation.mail = MailStatus::NotSent;
                },
            )
        })
    }

    fn prepare_mail(
        &self,
        id: InvitationId,
        link: TokenHash,
        now: SystemTime,
    ) -> PortFuture<'_, Option<(Email, Locale)>> {
        self.respond(move |state| {
            let stored = state.invitations.iter_mut().find(|stored| {
                let invitation = &stored.invitation;
                invitation.id == id
                    && invitation.status == InvitationStatus::Pending
                    && invitation.expires_at > now
                    && invitation.mail == MailStatus::Queued
            })?;
            stored.link = Some(link);
            Some((stored.invitation.email.clone(), Locale::En))
        })
    }

    fn mark_mailed(&self, id: InvitationId, link: TokenHash) -> PortFuture<'_, ()> {
        self.respond(move |state| {
            state
                .invitations
                .iter_mut()
                .filter(|stored| stored.invitation.id == id && stored.link == Some(link))
                .for_each(|stored| stored.invitation.mail = MailStatus::Sent);
        })
    }

    fn invitation_of(&self, link: TokenHash) -> PortFuture<'_, Option<Invitation>> {
        self.respond(move |state| {
            let held = state.invitations.iter().find(|stored| stored.link == Some(link));
            held.map(|stored| stored.invitation.clone())
        })
    }

    fn accept<'a>(
        &'a self,
        claim: InvitationClaim<'a>,
        name: Option<&'a DisplayName>,
        password_hash: Option<&'a str>,
        event: AuditEvent,
    ) -> PortFuture<'a, Option<MemberId>> {
        let accepted = self.respond(move |state| {
            let open = state.invitations.iter_mut().find(|stored| {
                let claimed = match claim {
                    InvitationClaim::Link(link) => stored.link == Some(link),
                    InvitationClaim::Email(email) => stored.invitation.email == *email,
                };
                claimed
                    && stored
                        .invitation
                        .status
                        .at(event.occurred_at, stored.invitation.expires_at)
                        == InvitationStatus::Pending
            });
            let Some(stored) = open.filter(|_| !state.acceptance_races) else {
                return Ok(None);
            };
            let email = stored.invitation.email.clone();
            if state.members.iter().any(|(known, _)| *known == email) {
                return Err(AppError::Conflict);
            }
            stored.invitation.status = InvitationStatus::Accepted;
            let member = member_id(state.members.len());
            state.accepted.push((member, name.cloned(), stored.invitation.role));
            state.members.push((email, password_hash.map(str::to_owned)));
            state.events.push((Some(member), event.action));
            Ok(Some(member))
        });
        Box::pin(async move { accepted.await? })
    }
}

/// Keeps what it is asked to mail, or fails while `down` is set.
#[derive(Default)]
struct Outbox {
    mails: Mutex<Vec<(Email, Token, Locale)>>,
    down: Mutex<bool>,
}

impl Mailer for Outbox {
    fn send_sign_in_link<'a>(&'a self, _: &'a Email, _: &'a Token) -> PortFuture<'a, ()> {
        Box::pin(async { Err(AppError::Unexpected("not an invitation".to_owned())) })
    }

    fn send_invitation<'a>(&'a self, to: &'a Email, link: &'a Token, locale: Locale) -> PortFuture<'a, ()> {
        let result = if *self.down.lock().unwrap() {
            Err(AppError::Unavailable("smtp".to_owned()))
        } else {
            let copy = Token::parse(link.expose().to_owned()).unwrap();
            self.mails.lock().unwrap().push((to.clone(), copy, locale));
            Ok(())
        };
        Box::pin(async move { result })
    }
}

impl Outbox {
    fn last_link(&self) -> Token {
        self.mails.lock().unwrap().pop().unwrap().1
    }
}

fn with_mailer(mailer: Option<Arc<dyn Mailer>>) -> (Membership, Arc<InMemory>) {
    let ports = Arc::new(InMemory::default());
    block_on(ports.administrator(&email())).unwrap();
    let membership = Membership::new(ports.clone(), mailer, ports.clone(), ports.clone(), ports.clone());
    (membership, ports)
}

fn membership() -> (Membership, Arc<InMemory>, Arc<Outbox>) {
    let outbox = Arc::new(Outbox::default());
    let (membership, ports) = with_mailer(Some(outbox.clone()));
    (membership, ports, outbox)
}

const fn first_page<K>() -> PageRequest<K> {
    PageRequest {
        after: None,
        limit: Limit::MAX,
    }
}

fn invite(membership: &Membership) -> Invitation {
    block_on(membership.invite(&ADMIN, &guest(), Role::Editor, None)).unwrap()
}

fn listed(membership: &Membership) -> Vec<(InvitationStatus, MailStatus)> {
    let page = block_on(membership.invitations(&ADMIN, first_page())).unwrap();
    page.items
        .into_iter()
        .map(|invitation| (invitation.status, invitation.mail))
        .collect()
}

fn status_of(membership: &Membership, link: &Token) -> Result<InvitationStatus, AppError> {
    block_on(membership.held(link)).map(|invitation| invitation.status)
}

#[test]
fn only_an_administrator_sees_the_emails_of_members() {
    let (membership, ..) = membership();

    for role in [Role::Administrator, Role::Editor, Role::Contributor, Role::Viewer] {
        let page = block_on(membership.members(&actor(role), first_page())).unwrap();
        let expected = (role == Role::Administrator).then(email);
        assert_eq!(page.items.len(), 1);
        assert_eq!(page.items[0].email, expected, "{role:?}");
    }
}

#[test]
fn members_and_invitations_come_in_pages() {
    let (membership, ports, _) = membership();
    block_on(ports.administrator(&Email::parse("second@example.org").unwrap())).unwrap();
    invite(&membership);
    invite(&membership);
    let limit = Limit::new(1).unwrap();

    let members = block_on(membership.members(&ADMIN, PageRequest { after: None, limit })).unwrap();
    assert_eq!((members.items[0].id, members.has_more), (member_id(0), true));
    let after = Some(members.items[0].id);
    let members = block_on(membership.members(&ADMIN, PageRequest { after, limit })).unwrap();
    assert_eq!((members.items[0].id, members.has_more), (member_id(1), false));

    let newest = block_on(membership.invitations(&ADMIN, PageRequest { after: None, limit })).unwrap();
    assert_eq!((newest.items[0].id, newest.has_more), (invitation_id(1), true));
    let after = Some(newest.items[0].id);
    let oldest = block_on(membership.invitations(&ADMIN, PageRequest { after, limit })).unwrap();
    assert_eq!((oldest.items[0].id, oldest.has_more), (invitation_id(0), false));
}

#[test]
fn a_member_who_is_not_an_administrator_cannot_invite_or_see_invitations() {
    let (membership, ports, _) = membership();
    let id = invite(&membership).id;
    let events = ports.events().len();

    for role in [Role::Editor, Role::Contributor, Role::Viewer] {
        let actor = actor(role);
        let invited = block_on(membership.invite(&actor, &guest(), Role::Viewer, None));
        assert_eq!(invited.err(), Some(AppError::Forbidden), "{role:?}");
        let refusals = [
            block_on(membership.invitations(&actor, first_page())).err(),
            block_on(membership.revoke(&actor, id)).err(),
            block_on(membership.resend(&actor, id)).err(),
            block_on(membership.create_link(&actor, id)).err(),
        ];
        assert_eq!(refusals, [const { Some(AppError::NotFound) }; 4], "{role:?}");
    }
    assert_eq!(ports.events().len(), events);
}

#[test]
fn an_invited_person_accepts_the_mailed_link_once() {
    let (membership, ports, outbox) = membership();
    let invitation = invite(&membership);
    assert_eq!(listed(&membership), [(InvitationStatus::Pending, MailStatus::Queued)]);

    block_on(membership.send(invitation.id)).unwrap();
    assert_eq!(listed(&membership), [(InvitationStatus::Pending, MailStatus::Sent)]);
    let (to, link, locale) = outbox.mails.lock().unwrap().pop().unwrap();
    assert_eq!((to, locale), (guest(), Locale::En));
    assert_eq!(block_on(membership.held(&link)).unwrap().email, guest());

    block_on(membership.accept(&link, &name(), &right())).unwrap();

    assert_eq!(status_of(&membership, &link), Ok(InvitationStatus::Accepted));
    let again = block_on(membership.accept(&link, &name(), &right()));
    assert_eq!(again, Err(AppError::NotFound));
    let state = ports.state.lock().unwrap();
    assert_eq!(state.accepted, [(member_id(1), Some(name()), Role::Editor)]);
    assert_eq!(
        state.members[1],
        (guest(), Some("hash of correct horse battery".to_owned()))
    );
    assert_eq!(
        state.events,
        [
            (Some(ADMIN.member), AuditAction::InvitationCreated),
            (Some(member_id(1)), AuditAction::InvitationAccepted),
        ]
    );
}

#[test]
fn a_mail_that_was_sent_is_not_sent_again() {
    let (membership, _, outbox) = membership();
    let id = invite(&membership).id;

    block_on(membership.send(id)).unwrap();
    block_on(membership.send(id)).unwrap();

    assert_eq!(outbox.mails.lock().unwrap().len(), 1);
}

#[test]
fn a_mail_that_fails_stays_queued_and_the_next_try_sends_a_link_that_works() {
    let (membership, _, outbox) = membership();
    let id = invite(&membership).id;
    *outbox.down.lock().unwrap() = true;

    let failed = block_on(membership.send(id));
    assert_eq!(failed, Err(AppError::Unavailable("smtp".to_owned())));
    assert_eq!(listed(&membership), [(InvitationStatus::Pending, MailStatus::Queued)]);

    *outbox.down.lock().unwrap() = false;
    block_on(membership.send(id)).unwrap();
    assert_eq!(
        status_of(&membership, &outbox.last_link()),
        Ok(InvitationStatus::Pending)
    );
}

#[test]
fn an_invitation_expires_after_7_days() {
    let (membership, ports, _) = membership();
    let id = invite(&membership).id;
    let link = block_on(membership.create_link(&ADMIN, id)).unwrap();

    ports.advance(INVITATION_LIFETIME.checked_sub(MINUTE).unwrap());
    assert_eq!(status_of(&membership, &link), Ok(InvitationStatus::Pending));
    ports.advance(MINUTE);

    assert_eq!(status_of(&membership, &link), Ok(InvitationStatus::Expired));
    assert_eq!(listed(&membership)[0].0, InvitationStatus::Expired);
    let accepted = block_on(membership.accept(&link, &name(), &right()));
    assert_eq!(accepted, Err(AppError::NotFound));
    let new_link = block_on(membership.create_link(&ADMIN, id));
    assert_eq!(new_link.err(), Some(AppError::NotFound));
}

#[test]
fn a_revoked_invitation_cannot_be_accepted_or_changed() {
    let (membership, ports, _) = membership();
    let id = invite(&membership).id;
    let link = block_on(membership.create_link(&ADMIN, id)).unwrap();

    block_on(membership.revoke(&ADMIN, id)).unwrap();

    assert_eq!(status_of(&membership, &link), Ok(InvitationStatus::Revoked));
    let refusals = [
        block_on(membership.accept(&link, &name(), &right())).err(),
        block_on(membership.revoke(&ADMIN, id)).err(),
        block_on(membership.resend(&ADMIN, id)).err(),
        block_on(membership.create_link(&ADMIN, id)).err(),
    ];
    assert_eq!(refusals, [const { Some(AppError::NotFound) }; 4]);
    let last = ports.events().pop();
    assert_eq!(last, Some((Some(ADMIN.member), AuditAction::InvitationRevoked)));
}

#[test]
fn a_resent_invitation_gets_a_new_link_and_7_new_days() {
    let (membership, ports, outbox) = membership();
    let id = invite(&membership).id;
    block_on(membership.send(id)).unwrap();
    let old_link = outbox.last_link();
    ports.advance(INVITATION_LIFETIME);

    block_on(membership.resend(&ADMIN, id)).unwrap();
    block_on(membership.send(id)).unwrap();

    assert_eq!(status_of(&membership, &old_link), Err(AppError::NotFound));
    let new_link = outbox.last_link();
    let held = block_on(membership.held(&new_link)).unwrap();
    assert_eq!(held.status, InvitationStatus::Pending);
    assert_eq!(held.expires_at, ports.now() + INVITATION_LIFETIME);
    let last = ports.events().pop();
    assert_eq!(last, Some((Some(ADMIN.member), AuditAction::InvitationResent)));
}

#[test]
fn a_link_an_administrator_creates_replaces_the_mailed_one_and_keeps_the_expiry() {
    let (membership, ports, outbox) = membership();
    let invitation = invite(&membership);
    block_on(membership.send(invitation.id)).unwrap();
    ports.advance(MINUTE);

    let link = block_on(membership.create_link(&ADMIN, invitation.id)).unwrap();

    assert_eq!(status_of(&membership, &outbox.last_link()), Err(AppError::NotFound));
    let held = block_on(membership.held(&link)).unwrap();
    assert_eq!(
        (held.expires_at, held.mail),
        (invitation.expires_at, MailStatus::NotSent)
    );
    block_on(membership.send(invitation.id)).unwrap();
    assert!(outbox.mails.lock().unwrap().is_empty(), "the queued mail is dropped");
    let last = ports.events().pop();
    assert_eq!(last, Some((Some(ADMIN.member), AuditAction::InvitationLinkCreated)));
}

#[test]
fn a_member_cannot_be_invited() {
    let (membership, ports, _) = membership();

    let invited = block_on(membership.invite(&ADMIN, &email(), Role::Viewer, None));

    assert_eq!(invited.err(), Some(AppError::Conflict));
    assert!(ports.state.lock().unwrap().invitations.is_empty());
}

#[test]
fn a_new_invitation_of_the_same_email_revokes_the_pending_one() {
    let (membership, ..) = membership();
    invite(&membership);

    invite(&membership);

    let statuses: Vec<_> = listed(&membership).into_iter().map(|(status, _)| status).collect();
    assert_eq!(statuses, [InvitationStatus::Pending, InvitationStatus::Revoked]);
}

#[test]
fn a_request_again_with_the_same_key_returns_the_first_invitation() {
    let (membership, ..) = membership();
    let key = IdempotencyKey::parse("k1").unwrap();

    let [first, second] =
        [(); 2].map(|()| block_on(membership.invite(&ADMIN, &guest(), Role::Viewer, Some(&key))).unwrap());

    assert_eq!(first, second);
    assert_eq!(listed(&membership).len(), 1);
}

#[test]
fn without_smtp_an_invitation_is_not_mailed_and_its_created_link_works() {
    let (membership, _) = with_mailer(None);
    let invitation = invite(&membership);
    assert_eq!(invitation.mail, MailStatus::NotSent);

    block_on(membership.resend(&ADMIN, invitation.id)).unwrap();
    assert_eq!(listed(&membership), [(InvitationStatus::Pending, MailStatus::NotSent)]);
    assert!(matches!(
        block_on(membership.send(invitation.id)),
        Err(AppError::Unavailable(_))
    ));
    let link = block_on(membership.create_link(&ADMIN, invitation.id)).unwrap();
    assert_eq!(block_on(membership.accept(&link, &name(), &right())), Ok(()));
}

#[test]
fn a_mail_queued_before_smtp_was_removed_shows_as_not_sent() {
    let (with_smtp, ports, _) = membership();
    invite(&with_smtp);

    let without = Membership::new(ports.clone(), None, ports.clone(), ports.clone(), ports);

    assert_eq!(listed(&without), [(InvitationStatus::Pending, MailStatus::NotSent)]);
}

#[test]
fn an_invitation_accepted_or_joined_by_someone_else_meanwhile_is_refused() {
    let (membership, ports, _) = membership();
    let id = invite(&membership).id;
    let link = block_on(membership.create_link(&ADMIN, id)).unwrap();

    ports.state.lock().unwrap().acceptance_races = true;
    let raced = block_on(membership.accept(&link, &name(), &right()));
    assert_eq!(raced, Err(AppError::NotFound));

    ports.state.lock().unwrap().acceptance_races = false;
    block_on(ports.administrator(&guest())).unwrap();
    let joined = block_on(membership.accept(&link, &name(), &right()));
    assert_eq!(joined, Err(AppError::Conflict));
}

#[test]
fn each_use_case_passes_on_the_store_error() {
    let (membership, ports, _) = membership();
    let id = invite(&membership).id;
    let link = block_on(membership.create_link(&ADMIN, id)).unwrap();
    ports.state.lock().unwrap().down = true;

    let errors = [
        block_on(membership.members(&ADMIN, first_page())).err(),
        block_on(membership.reset_mfa(&ADMIN, member_id(1))).err(),
        block_on(membership.invitations(&ADMIN, first_page())).err(),
        block_on(membership.invite(&ADMIN, &guest(), Role::Viewer, None)).err(),
        block_on(membership.revoke(&ADMIN, id)).err(),
        block_on(membership.resend(&ADMIN, id)).err(),
        block_on(membership.create_link(&ADMIN, id)).err(),
        block_on(membership.send(id)).err(),
        block_on(membership.held(&link)).err(),
        block_on(membership.accept(&link, &name(), &right())).err(),
    ];

    let down = || Some(AppError::Unavailable("database".to_owned()));
    assert_eq!(errors, std::array::from_fn(|_| down()));
}

#[test]
fn only_an_administrator_resets_the_mfa_of_another_member() {
    let (membership, ports, _) = membership();
    let other = block_on(ports.administrator(&guest())).unwrap();
    let events = ports.events().len();
    for role in [Role::Editor, Role::Contributor, Role::Viewer] {
        let refused = block_on(membership.reset_mfa(&actor(role), other));
        assert_eq!(refused, Err(AppError::Forbidden), "{role:?}");
    }
    assert_eq!(
        block_on(membership.reset_mfa(&ADMIN, ADMIN.member)),
        Err(AppError::Forbidden)
    );
    let unknown = MemberId::new(Uuid::from_u128(9));
    assert_eq!(block_on(membership.reset_mfa(&ADMIN, unknown)), Err(AppError::NotFound));
    assert_eq!(ports.events().len(), events);

    assert_eq!(block_on(membership.reset_mfa(&ADMIN, other)), Ok(()));
    assert_eq!(ports.events()[events..], [(Some(ADMIN.member), AuditAction::MfaReset)]);
}
