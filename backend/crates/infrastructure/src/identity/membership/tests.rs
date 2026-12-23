use std::time::Duration;

use application::identity::IdentityStore;
use application::job::{Job, JobQueue};

use domain::identity::MfaPolicy;

use super::*;
use crate::identity::PgIdentityStore;
use crate::job::PgJobQueue;

const NOW: SystemTime = SystemTime::UNIX_EPOCH;
const DAY: Duration = Duration::from_hours(24);
const LINK: TokenHash = TokenHash([1; 32]);
const NEXT_LINK: TokenHash = TokenHash([2; 32]);

fn address(raw: &str) -> Email {
    Email::parse(raw).unwrap()
}

fn guest() -> Email {
    address("guest@example.org")
}

const fn event(member: Option<MemberId>, action: AuditAction, occurred_at: SystemTime) -> AuditEvent {
    AuditEvent {
        member,
        action,
        occurred_at,
    }
}

async fn with_administrator(pool: &PgPool) -> (PgMemberStore, MemberId) {
    let member = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional)
        .administrator(&address("admin@example.org"))
        .await
        .unwrap();
    (PgMemberStore::new(pool.clone()), member)
}

async fn invite_at(
    store: &PgMemberStore,
    by: MemberId,
    email: &Email,
    key: Option<&str>,
    now: SystemTime,
) -> Result<Invitation, AppError> {
    let new = NewInvitation {
        email,
        role: Role::Editor,
        expires_at: now + 7 * DAY,
        mail: MailStatus::Queued,
    };
    let key = key.map(|key| IdempotencyKey::parse(key).unwrap());
    store
        .invite(new, key.as_ref(), event(Some(by), AuditAction::InvitationCreated, now))
        .await
}

/// An administrator and an invitation of `guest()`, created at `NOW`, whose mail is queued.
async fn with_invitation(pool: &PgPool) -> (PgMemberStore, MemberId, InvitationId) {
    let (store, admin) = with_administrator(pool).await;
    let invitation = invite_at(&store, admin, &guest(), None, NOW).await.unwrap();
    (store, admin, invitation.id)
}

async fn stored(store: &PgMemberStore, id: InvitationId) -> Invitation {
    let invitations = store.invitations(None, 50).await.unwrap();
    invitations.into_iter().find(|invitation| invitation.id == id).unwrap()
}

async fn events_of(pool: &PgPool, id: InvitationId) -> Vec<String> {
    sqlx::query_scalar("SELECT action FROM audit_event WHERE target_id = $1 ORDER BY id")
        .bind(id.as_uuid())
        .fetch_all(pool)
        .await
        .unwrap()
}

async fn accept(
    store: &PgMemberStore,
    claim: InvitationClaim<'_>,
    now: SystemTime,
) -> Result<Option<MemberId>, AppError> {
    let name = DisplayName::parse("Guest").unwrap();
    let accepted = event(None, AuditAction::InvitationAccepted, now);
    store.accept(claim, Some(&name), Some("hash"), accepted).await
}

#[sqlx::test]
async fn members_are_listed_in_the_order_they_joined(pool: PgPool) {
    let (store, admin, _) = with_invitation(&pool).await;
    let guest = accept(&store, InvitationClaim::Email(&guest()), NOW)
        .await
        .unwrap()
        .unwrap();

    let members = store.members(None, 50).await.unwrap();

    let ids: Vec<_> = members.iter().map(|member| member.id).collect();
    assert_eq!(ids, [admin, guest]);
    assert_eq!(members[0].display_name, None);
    assert_eq!(members[1].display_name, Some(DisplayName::parse("Guest").unwrap()));
    assert_eq!(members[1].role, Role::Editor);
    assert_eq!(store.members(Some(admin), 50).await.unwrap().len(), 1);
    assert_eq!(store.members(None, 1).await.unwrap().len(), 1);
}

#[sqlx::test]
async fn invitations_are_listed_newest_first(pool: PgPool) {
    let (store, admin, first) = with_invitation(&pool).await;
    let second = invite_at(&store, admin, &address("other@example.org"), None, NOW)
        .await
        .unwrap();

    let ids: Vec<_> = store
        .invitations(None, 50)
        .await
        .unwrap()
        .iter()
        .map(|it| it.id)
        .collect();

    assert_eq!(ids, [second.id, first]);
    assert_eq!(store.invitations(Some(second.id), 50).await.unwrap()[0].id, first);
}

#[sqlx::test]
async fn an_invitation_queues_its_mail_and_writes_an_event(pool: PgPool) {
    let (store, _, id) = with_invitation(&pool).await;

    let job = PgJobQueue::new(pool.clone())
        .claim(NOW, NOW + DAY)
        .await
        .unwrap()
        .unwrap();

    assert_eq!(job.job, Job::SendInvitation(id));
    assert_eq!(
        stored(&store, id).await,
        Invitation {
            id,
            email: guest(),
            role: Role::Editor,
            status: InvitationStatus::Pending,
            expires_at: NOW + 7 * DAY,
            mail: MailStatus::Queued,
        }
    );
    assert_eq!(events_of(&pool, id).await, ["invitation.created"]);
}

#[sqlx::test]
async fn inviting_the_email_again_revokes_the_pending_invitation(pool: PgPool) {
    let (store, admin, first) = with_invitation(&pool).await;

    let second = invite_at(&store, admin, &guest(), None, NOW).await.unwrap();

    assert_eq!(stored(&store, first).await.status, InvitationStatus::Revoked);
    assert_eq!(second.status, InvitationStatus::Pending);
    assert_eq!(
        events_of(&pool, first).await,
        ["invitation.created", "invitation.revoked"]
    );
}

#[sqlx::test]
async fn inviting_deletes_the_invitations_that_expired_more_than_30_days_ago(pool: PgPool) {
    let (store, admin, first) = with_invitation(&pool).await;
    let expired = NOW + 7 * DAY;
    let other = address("other@example.org");
    let last = address("last@example.org");

    let second = invite_at(&store, admin, &other, None, expired + 30 * DAY)
        .await
        .unwrap()
        .id;
    let kept = store.invitations(None, 50).await.unwrap();
    invite_at(&store, admin, &last, None, expired + 31 * DAY).await.unwrap();
    let left = store.invitations(None, 50).await.unwrap();

    assert!(kept.iter().any(|it| it.id == first));
    assert!(left.iter().all(|it| it.id != first));
    assert!(left.iter().any(|it| it.id == second));
}

#[sqlx::test]
async fn an_email_of_a_member_gets_no_invitation(pool: PgPool) {
    let (store, admin) = with_administrator(&pool).await;

    let invited = invite_at(&store, admin, &address("admin@example.org"), None, NOW).await;

    assert_eq!(invited, Err(AppError::Conflict));
    assert_eq!(store.invitations(None, 50).await.unwrap(), []);
}

#[sqlx::test]
async fn the_same_idempotency_key_creates_one_invitation_for_a_day(pool: PgPool) {
    let (store, admin) = with_administrator(&pool).await;
    let first = invite_at(&store, admin, &guest(), Some("key"), NOW).await.unwrap();

    let again = invite_at(&store, admin, &guest(), Some("key"), NOW + DAY / 2)
        .await
        .unwrap();
    let next_day = invite_at(&store, admin, &guest(), Some("key"), NOW + DAY)
        .await
        .unwrap();

    assert_eq!(again, first);
    assert_ne!(next_day.id, first.id);
}

#[sqlx::test]
async fn requests_at_the_same_time_leave_one_pending_invitation(pool: PgPool) {
    let (store, admin) = with_administrator(&pool).await;
    let guest = guest();

    let (first, second) = tokio::join!(
        invite_at(&store, admin, &guest, None, NOW),
        invite_at(&store, admin, &guest, None, NOW),
    );

    assert!(first.is_ok() && second.is_ok());
    let invitations = store.invitations(None, 50).await.unwrap();
    let pending = invitations.iter().filter(|it| it.status == InvitationStatus::Pending);
    assert_eq!(pending.count(), 1);
}

#[sqlx::test]
async fn only_a_pending_invitation_is_revoked(pool: PgPool) {
    let (store, admin, id) = with_invitation(&pool).await;
    let revoked = event(Some(admin), AuditAction::InvitationRevoked, NOW);

    assert_eq!(store.revoke(id, revoked).await, Ok(true));
    assert_eq!(store.revoke(id, revoked).await, Ok(false));

    assert_eq!(stored(&store, id).await.status, InvitationStatus::Revoked);
    assert_eq!(events_of(&pool, id).await, ["invitation.created", "invitation.revoked"]);
}

#[sqlx::test]
async fn renewing_removes_the_link_and_queues_one_mail(pool: PgPool) {
    let (store, admin, id) = with_invitation(&pool).await;
    store.prepare_mail(id, LINK, NOW).await.unwrap();
    let resent = event(Some(admin), AuditAction::InvitationResent, NOW + 8 * DAY);

    let renewed = store.renew(id, NOW + 15 * DAY, MailStatus::Queued, resent).await;

    assert_eq!(renewed, Ok(true));
    assert_eq!(store.invitation_of(LINK).await, Ok(None));
    assert_eq!(stored(&store, id).await.expires_at, NOW + 15 * DAY);
    let queue = PgJobQueue::new(pool.clone());
    assert!(queue.claim(NOW, NOW + DAY).await.unwrap().is_some());
    assert_eq!(queue.claim(NOW, NOW + DAY).await.unwrap(), None);
    assert_eq!(events_of(&pool, id).await, ["invitation.created", "invitation.resent"]);
}

#[sqlx::test]
async fn an_invitation_that_is_not_pending_is_not_renewed(pool: PgPool) {
    let (store, admin, id) = with_invitation(&pool).await;
    accept(&store, InvitationClaim::Email(&guest()), NOW).await.unwrap();
    let resent = event(Some(admin), AuditAction::InvitationResent, NOW);

    assert_eq!(store.renew(id, NOW + DAY, MailStatus::Queued, resent).await, Ok(false));
}

#[sqlx::test]
async fn a_link_to_hand_over_replaces_the_mailed_link_until_the_invitation_expires(pool: PgPool) {
    let (store, admin, id) = with_invitation(&pool).await;
    store.prepare_mail(id, LINK, NOW).await.unwrap();
    let created = |now| event(Some(admin), AuditAction::InvitationLinkCreated, now);

    assert_eq!(store.replace_link(id, NEXT_LINK, created(NOW)).await, Ok(true));
    assert_eq!(store.replace_link(id, LINK, created(NOW + 7 * DAY)).await, Ok(false));

    assert_eq!(store.invitation_of(LINK).await, Ok(None));
    let held = store.invitation_of(NEXT_LINK).await.unwrap().unwrap();
    assert_eq!((held.id, held.mail), (id, MailStatus::NotSent));
    assert_eq!(store.prepare_mail(id, LINK, NOW).await, Ok(None));
}

#[sqlx::test]
async fn a_mail_goes_out_in_the_default_locale_of_the_church(pool: PgPool) {
    let (store, _, id) = with_invitation(&pool).await;

    assert_eq!(
        store.prepare_mail(id, LINK, NOW).await,
        Ok(Some((guest(), Locale::ZhHantTw)))
    );
    sqlx::query("UPDATE church_settings SET default_locale = 'en'")
        .execute(&pool)
        .await
        .unwrap();

    assert_eq!(store.prepare_mail(id, LINK, NOW).await, Ok(Some((guest(), Locale::En))));
    assert_eq!(store.prepare_mail(id, LINK, NOW + 7 * DAY).await, Ok(None));
}

#[sqlx::test]
async fn only_the_current_link_counts_as_mailed(pool: PgPool) {
    let (store, _, id) = with_invitation(&pool).await;
    store.prepare_mail(id, NEXT_LINK, NOW).await.unwrap();

    store.mark_mailed(id, LINK).await.unwrap();
    assert_eq!(stored(&store, id).await.mail, MailStatus::Queued);

    store.mark_mailed(id, NEXT_LINK).await.unwrap();
    assert_eq!(stored(&store, id).await.mail, MailStatus::Sent);
}

#[sqlx::test]
async fn a_queued_mail_whose_job_failed_shows_as_not_sent(pool: PgPool) {
    let (store, _, id) = with_invitation(&pool).await;
    let queue = PgJobQueue::new(pool.clone());
    let job = queue.claim(NOW, NOW + DAY).await.unwrap().unwrap();

    queue.fail(job.id, "smtp down").await.unwrap();

    assert_eq!(stored(&store, id).await.mail, MailStatus::NotSent);
}

#[sqlx::test]
async fn a_mail_that_failed_shows_as_not_sent_until_a_retry_sends_it(pool: PgPool) {
    let (store, _, id) = with_invitation(&pool).await;
    let queue = PgJobQueue::new(pool.clone());
    let job = queue.claim(NOW, NOW + DAY).await.unwrap().unwrap();
    store.prepare_mail(id, LINK, NOW).await.unwrap();

    queue.retry(job.id, NOW + DAY, "smtp down").await.unwrap();
    assert_eq!(stored(&store, id).await.mail, MailStatus::NotSent);

    assert!(queue.claim(NOW + DAY, NOW + 2 * DAY).await.unwrap().is_some());
    store.prepare_mail(id, NEXT_LINK, NOW + DAY).await.unwrap();
    store.mark_mailed(id, NEXT_LINK).await.unwrap();
    assert_eq!(stored(&store, id).await.mail, MailStatus::Sent);
}

#[sqlx::test]
async fn a_link_is_accepted_once_and_creates_the_member(pool: PgPool) {
    let (store, _, id) = with_invitation(&pool).await;
    store.prepare_mail(id, LINK, NOW).await.unwrap();

    let member = accept(&store, InvitationClaim::Link(LINK), NOW).await.unwrap().unwrap();

    assert_eq!(accept(&store, InvitationClaim::Link(LINK), NOW).await, Ok(None));
    let held = store.invitation_of(LINK).await.unwrap().unwrap();
    assert_eq!(held.status, InvitationStatus::Accepted);
    let credential = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional)
        .credential(&guest())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(credential.member, member);
    assert_eq!(credential.password_hash.as_deref(), Some("hash"));
    let by: Option<Uuid> = sqlx::query_scalar("SELECT member_id FROM audit_event WHERE action = 'invitation.accepted'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(by, Some(member.as_uuid()));
}

#[sqlx::test]
async fn an_expired_invitation_is_not_accepted(pool: PgPool) {
    let (store, _, id) = with_invitation(&pool).await;
    store.prepare_mail(id, LINK, NOW).await.unwrap();

    let later = NOW + 7 * DAY;

    assert_eq!(accept(&store, InvitationClaim::Link(LINK), later).await, Ok(None));
    assert_eq!(accept(&store, InvitationClaim::Email(&guest()), later).await, Ok(None));
}

#[sqlx::test]
async fn accepting_changes_nothing_when_a_member_has_the_email(pool: PgPool) {
    let (store, _, id) = with_invitation(&pool).await;
    PgIdentityStore::new(pool.clone(), MfaPolicy::Optional)
        .administrator(&guest())
        .await
        .unwrap();

    let accepted = accept(&store, InvitationClaim::Email(&guest()), NOW).await;

    assert_eq!(accepted, Err(AppError::Conflict));
    assert_eq!(stored(&store, id).await.status, InvitationStatus::Pending);
}

#[test]
fn a_row_that_the_domain_refuses_is_unexpected() {
    assert!(matches!(email("x"), Err(AppError::Unexpected(_))));
    assert!(matches!(role("owner"), Err(AppError::Unexpected(_))));
}
