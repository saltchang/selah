use std::time::Duration;

use application::identity::IdentityStore;
use domain::audit::AuditAction;
use domain::identity::{Client, MfaPolicy};
use domain::shared::{Actor, Role};
use sqlx::PgPool;

use super::*;

const NOW: SystemTime = SystemTime::UNIX_EPOCH;
const MINUTE: Duration = Duration::from_mins(1);

fn hash(byte: u8) -> TokenHash {
    TokenHash([byte; 32])
}

fn email(raw: &str) -> Email {
    Email::parse(raw).unwrap()
}

fn signed_in(member: MemberId) -> AuditEvent {
    AuditEvent {
        member: Some(member),
        action: AuditAction::SignInSucceeded,
        occurred_at: NOW,
    }
}

async fn queued_attempts(pool: &PgPool) -> Vec<uuid::Uuid> {
    sqlx::query_scalar!(r#"SELECT sign_in_attempt_id AS "id!" FROM job WHERE kind = 'send_sign_in_link' ORDER BY id"#)
        .fetch_all(pool)
        .await
        .unwrap()
}

/// A member, and an attempt for the member's email from browser `hash(1)` with the link `hash(2)`, which expires a
/// minute after `NOW`.
async fn with_link(pool: &PgPool) -> (PgIdentityStore, MemberId, SignInAttemptId) {
    let store = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);
    let member = store.administrator(&email("member@example.org")).await.unwrap();
    store
        .start_attempt(hash(1), &email("member@example.org"), NOW + MINUTE)
        .await
        .unwrap();
    let attempt = SignInAttemptId::new(queued_attempts(pool).await[0]);
    store.set_link(attempt, hash(2)).await.unwrap();
    (store, member, attempt)
}

#[sqlx::test]
async fn an_attempt_and_its_job_are_stored_together(pool: PgPool) {
    let store = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);

    store
        .start_attempt(hash(1), &email("stranger@example.org"), NOW + MINUTE)
        .await
        .unwrap();

    assert_eq!(queued_attempts(&pool).await.len(), 1);
}

#[sqlx::test]
async fn a_new_attempt_deletes_the_attempts_that_expired_a_day_before_it_expires(pool: PgPool) {
    let store = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);
    let day = Duration::from_hours(24);
    for (browser, expires_at) in [(1, NOW), (2, NOW + MINUTE)] {
        store
            .start_attempt(hash(browser), &email("stranger@example.org"), expires_at)
            .await
            .unwrap();
    }

    store
        .start_attempt(hash(3), &email("stranger@example.org"), NOW + day + MINUTE / 2)
        .await
        .unwrap();

    let left = sqlx::query_scalar!(r#"SELECT browser_hash AS "hash!" FROM sign_in_attempt ORDER BY browser_hash"#)
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(left, [hash(2).0.to_vec(), hash(3).0.to_vec()]);
    assert_eq!(queued_attempts(&pool).await.len(), 2);
}

#[sqlx::test]
async fn an_attempt_whose_job_cannot_be_stored_is_not_stored(pool: PgPool) {
    sqlx::query!("ALTER TABLE job ADD CONSTRAINT no_jobs CHECK (false) NOT VALID")
        .execute(&pool)
        .await
        .unwrap();
    let store = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);

    assert!(
        store
            .start_attempt(hash(1), &email("member@example.org"), NOW + MINUTE)
            .await
            .is_err()
    );
    let attempts = sqlx::query_scalar!(r#"SELECT count(*) AS "count!" FROM sign_in_attempt"#)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(attempts, 0);
}

#[sqlx::test]
async fn the_recipient_is_the_member_of_an_open_attempt(pool: PgPool) {
    let (store, _, attempt) = with_link(&pool).await;

    assert_eq!(
        store.recipient(attempt, NOW).await.unwrap(),
        Some(email("member@example.org"))
    );
    assert_eq!(store.recipient(attempt, NOW + MINUTE).await.unwrap(), None);
}

#[sqlx::test]
async fn an_attempt_for_an_email_no_member_has_has_no_recipient(pool: PgPool) {
    let store = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);
    store
        .start_attempt(hash(1), &email("stranger@example.org"), NOW + MINUTE)
        .await
        .unwrap();
    let attempt = SignInAttemptId::new(queued_attempts(&pool).await[0]);

    assert_eq!(store.recipient(attempt, NOW).await.unwrap(), None);
}

#[sqlx::test]
async fn a_link_signs_in_once_in_the_browser_that_started_the_attempt(pool: PgPool) {
    let (store, member, attempt) = with_link(&pool).await;

    assert_eq!(store.link_member(hash(9), hash(2), NOW).await.unwrap(), None);
    assert_eq!(store.link_member(hash(1), hash(2), NOW).await.unwrap(), Some(member));
    assert_eq!(
        store
            .use_link(hash(9), hash(2), hash(3), signed_in(member))
            .await
            .unwrap(),
        None
    );
    assert_eq!(
        store
            .use_link(hash(1), hash(2), hash(3), signed_in(member))
            .await
            .unwrap(),
        Some(FirstFactor::SignedIn)
    );

    assert_eq!(
        store
            .use_link(hash(1), hash(2), hash(4), signed_in(member))
            .await
            .unwrap(),
        None
    );
    assert_eq!(store.link_member(hash(1), hash(2), NOW).await.unwrap(), None);
    assert_eq!(store.recipient(attempt, NOW).await.unwrap(), None);
    let session = store
        .touch_session(hash(3), Client::Web, NOW, NOW - MINUTE, NOW - MINUTE)
        .await
        .unwrap();
    assert_eq!(
        session.map(|session| session.actor),
        Some(Actor {
            member,
            role: Role::Administrator
        })
    );
    let actions = sqlx::query_scalar!("SELECT action FROM audit_event")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(actions, vec!["sign_in.succeeded".to_owned()]);
}

#[sqlx::test]
async fn an_expired_link_does_not_sign_in(pool: PgPool) {
    let (store, member, _) = with_link(&pool).await;
    let later = AuditEvent {
        occurred_at: NOW + MINUTE,
        ..signed_in(member)
    };

    assert_eq!(store.link_member(hash(1), hash(2), NOW + MINUTE).await.unwrap(), None);
    assert_eq!(store.use_link(hash(1), hash(2), hash(3), later).await.unwrap(), None);
}

#[sqlx::test]
async fn a_new_link_replaces_the_earlier_one(pool: PgPool) {
    let (store, member, attempt) = with_link(&pool).await;

    store.set_link(attempt, hash(5)).await.unwrap();

    assert_eq!(store.link_member(hash(1), hash(2), NOW).await.unwrap(), None);
    assert_eq!(store.link_member(hash(1), hash(5), NOW).await.unwrap(), Some(member));
}

#[sqlx::test]
async fn an_event_without_a_member_signs_in_no_one(pool: PgPool) {
    let (store, _, _) = with_link(&pool).await;
    let event = AuditEvent {
        member: None,
        action: AuditAction::SignInSucceeded,
        occurred_at: NOW,
    };

    assert_eq!(store.use_link(hash(1), hash(2), hash(3), event).await.unwrap(), None);
}
