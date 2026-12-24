use std::time::Duration;

use application::identity::{FirstFactor, IdentityStore, SignInLinkStore};
use domain::audit::AuditAction;
use domain::shared::SignInAttemptId;
use sqlx::PgPool;

use super::super::tests::{LOCK_WAIT, MINUTE, NOW, actions, email, event, link, lock_waits, own_session, with_link};
use super::*;

const SEALED: [u8; 61] = [7; 61];

/// A member who enabled TOTP in the time step 100, with the recovery codes `link(11)` and `link(12)`.
async fn with_totp(pool: &PgPool) -> (PgIdentityStore, MemberId) {
    let (store, member) = with_link(pool).await;
    let session = own_session(&store, member).await;
    assert_eq!(
        store.enrol(member, session, SEALED.to_vec()).await.unwrap(),
        Some(email())
    );
    let enabled = event(member, AuditAction::TotpEnabled, NOW);
    let codes = vec![link(11), link(12)];
    assert!(
        store
            .enable(member, session, SEALED.to_vec(), 100, codes, enabled)
            .await
            .unwrap()
    );
    sqlx::query("DELETE FROM session").execute(pool).await.unwrap();
    (store, member)
}

const fn left(count: u32) -> TotpStatus {
    TotpStatus {
        enabled: true,
        recovery_codes_left: count,
    }
}

async fn rows(pool: &PgPool, table: &'static str) -> i64 {
    let count = match table {
        "session" => sqlx::query_scalar("SELECT count(*) FROM session"),
        "pending_sign_in" => sqlx::query_scalar("SELECT count(*) FROM pending_sign_in"),
        _ => sqlx::query_scalar("SELECT (SELECT count(*) FROM totp) + (SELECT count(*) FROM recovery_code)"),
    };
    count.fetch_one(pool).await.unwrap()
}

#[sqlx::test]
async fn a_secret_is_replaced_until_it_is_enabled(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    let session = own_session(&store, member).await;
    assert_eq!(store.sealed_secret(member, false).await.unwrap(), None);
    store.enrol(member, session, vec![1; 61]).await.unwrap();
    store.enrol(member, session, SEALED.to_vec()).await.unwrap();
    assert_eq!(store.sealed_secret(member, false).await.unwrap(), Some(SEALED.to_vec()));
    assert_eq!(store.sealed_secret(member, true).await.unwrap(), None);
    assert!(!store.status(member).await.unwrap().enabled);

    let enabled = event(member, AuditAction::TotpEnabled, NOW);
    let replaced = store
        .enable(member, session, vec![1; 61], 100, vec![link(11)], enabled)
        .await;
    assert!(!replaced.unwrap(), "the code belongs to a secret that was replaced");
    assert!(
        store
            .enable(member, session, SEALED.to_vec(), 100, vec![link(11)], enabled)
            .await
            .unwrap()
    );
    assert!(
        !store
            .enable(member, session, SEALED.to_vec(), 200, vec![link(12)], enabled)
            .await
            .unwrap()
    );
    assert_eq!(store.enrol(member, session, vec![1; 61]).await.unwrap(), None);
    assert_eq!(store.sealed_secret(member, true).await.unwrap(), Some(SEALED.to_vec()));
    assert_eq!(store.status(member).await.unwrap(), left(1));
    assert_eq!(actions(&pool).await, ["setup_link.created", "totp.enabled"]);
}

#[sqlx::test]
async fn a_member_who_enabled_totp_gets_a_pending_sign_in_and_no_session(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    let signed_in = event(member, AuditAction::SignInSucceeded, NOW);
    assert_eq!(
        store.sign_in(member, link(1), signed_in).await.unwrap(),
        FirstFactor::SignedIn
    );
    let session = link(1);
    store.enrol(member, session, SEALED.to_vec()).await.unwrap();
    let enabled = event(member, AuditAction::TotpEnabled, NOW);
    store
        .enable(member, session, SEALED.to_vec(), 100, vec![link(11)], enabled)
        .await
        .unwrap();
    assert_eq!(
        store.sign_in(member, link(2), signed_in).await.unwrap(),
        FirstFactor::NeedsCode
    );

    assert_eq!(rows(&pool, "session").await, 1);
    assert_eq!(store.pending_member(link(2), NOW).await.unwrap(), None);
    assert_eq!(store.pending_member(link(2), NOW - MINUTE).await.unwrap(), Some(member));
    assert_eq!(
        actions(&pool).await,
        ["setup_link.created", "sign_in.succeeded", "totp.enabled"]
    );
}

#[sqlx::test]
async fn a_sign_in_link_of_a_member_who_enabled_totp_starts_no_session(pool: PgPool) {
    let (store, member) = with_totp(&pool).await;
    store.start_attempt(link(1), &email(), NOW + MINUTE).await.unwrap();
    let attempt = sqlx::query_scalar("SELECT id FROM sign_in_attempt")
        .fetch_one(&pool)
        .await
        .unwrap();
    store.set_link(SignInAttemptId::new(attempt), link(2)).await.unwrap();
    let signed_in = event(member, AuditAction::SignInSucceeded, NOW);
    assert_eq!(
        store.use_link(link(1), link(2), link(3), signed_in).await.unwrap(),
        Some(FirstFactor::NeedsCode)
    );
    assert_eq!(rows(&pool, "session").await, 0);
    assert_eq!(rows(&pool, "pending_sign_in").await, 1);
}

#[sqlx::test]
async fn a_new_pending_sign_in_removes_the_expired_ones(pool: PgPool) {
    let (store, member) = with_totp(&pool).await;
    for (token, at) in [(1, NOW), (2, NOW + MINUTE), (3, NOW + 10 * MINUTE)] {
        let signed_in = event(member, AuditAction::SignInSucceeded, at);
        store.sign_in(member, link(token), signed_in).await.unwrap();
    }
    assert_eq!(rows(&pool, "pending_sign_in").await, 2);
}

#[sqlx::test]
async fn a_new_pending_sign_in_does_not_wait_for_an_expired_one_that_another_request_locks(pool: PgPool) {
    let (store, member) = with_totp(&pool).await;
    let sign_in = |token, at| store.sign_in(member, link(token), event(member, AuditAction::SignInSucceeded, at));
    sign_in(1, NOW).await.unwrap();
    let mut other = pool.begin().await.unwrap();
    sqlx::query("SELECT FROM pending_sign_in FOR UPDATE")
        .execute(&mut *other)
        .await
        .unwrap();
    let signed_in = tokio::time::timeout(LOCK_WAIT, sign_in(2, NOW + 10 * MINUTE)).await;
    assert_eq!(signed_in.unwrap().unwrap(), FirstFactor::NeedsCode);
}

#[sqlx::test]
async fn a_proof_finishes_a_pending_sign_in_once(pool: PgPool) {
    let (store, member) = with_totp(&pool).await;
    let signed_in = event(member, AuditAction::SignInSucceeded, NOW);
    let with_code = event(member, AuditAction::SignInWithRecoveryCode, NOW);
    store.sign_in(member, link(1), signed_in).await.unwrap();
    store.sign_in(member, link(2), signed_in).await.unwrap();

    for refused in [Proof::TimeStep(99), Proof::TimeStep(100), Proof::RecoveryCode(link(13))] {
        let finished = store.finish_sign_in(link(1), refused, link(5), signed_in).await;
        assert_eq!(finished.unwrap(), None, "{refused:?}");
    }
    assert_eq!(rows(&pool, "session").await, 0);
    let finish = |pending, proof, session, event| store.finish_sign_in(pending, proof, session, event);
    assert_eq!(
        finish(link(1), Proof::TimeStep(101), link(5), signed_in).await.unwrap(),
        Some(2)
    );
    assert_eq!(
        finish(link(1), Proof::TimeStep(102), link(6), signed_in).await.unwrap(),
        None,
        "the pending sign-in is used up"
    );
    assert_eq!(
        finish(link(2), Proof::TimeStep(101), link(6), signed_in).await.unwrap(),
        None,
        "the time step is used up"
    );
    let recovery = Proof::RecoveryCode(link(11));
    assert_eq!(finish(link(2), recovery, link(6), with_code).await.unwrap(), Some(1));
    store.sign_in(member, link(3), signed_in).await.unwrap();
    assert_eq!(finish(link(3), recovery, link(7), with_code).await.unwrap(), None);

    let session = store.touch_session(link(5), Client::Web, NOW, NOW - MINUTE, NOW - MINUTE);
    assert_eq!(session.await.unwrap().map(|session| session.actor.member), Some(member));
    assert_eq!(
        actions(&pool).await[2..],
        ["sign_in.succeeded", "sign_in.succeeded_with_recovery_code"]
    );
}

#[sqlx::test]
async fn a_proof_renews_the_authentication_time_once(pool: PgPool) {
    let (store, member) = with_totp(&pool).await;
    let session = own_session(&store, member).await;
    let verified = event(member, AuditAction::ReauthenticationSucceeded, NOW + MINUTE);
    let verify = |step| store.reauthenticate_with_code(member, session, Proof::TimeStep(step), verified);
    let signed_in_at = store.authenticated_at(session).await.unwrap();
    assert!(!verify(100).await.unwrap());
    assert_eq!(store.authenticated_at(session).await.unwrap(), signed_in_at);
    assert!(verify(101).await.unwrap());
    assert!(!verify(101).await.unwrap());
    assert_eq!(store.authenticated_at(session).await.unwrap(), Some(NOW + MINUTE));
    assert_eq!(actions(&pool).await.last().unwrap(), "reauthentication.succeeded");
}

#[sqlx::test]
async fn a_proof_replaces_the_recovery_codes(pool: PgPool) {
    let (store, member) = with_totp(&pool).await;
    let replaced = event(member, AuditAction::RecoveryCodesRegenerated, NOW);
    let replace = |proof| store.replace_recovery_codes(member, proof, vec![link(21), link(22), link(23)], replaced);
    assert!(!replace(Proof::TimeStep(100)).await.unwrap());
    assert_eq!(store.status(member).await.unwrap(), left(2));
    assert!(replace(Proof::RecoveryCode(link(11))).await.unwrap());
    assert_eq!(store.status(member).await.unwrap(), left(3));
    assert!(!replace(Proof::RecoveryCode(link(12))).await.unwrap());
    assert_eq!(actions(&pool).await[2..], ["recovery_codes.regenerated"]);
}

#[sqlx::test]
async fn a_proof_disables_totp_and_ends_the_pending_sign_ins(pool: PgPool) {
    let (store, member) = with_totp(&pool).await;
    let signed_in = event(member, AuditAction::SignInSucceeded, NOW);
    store.sign_in(member, link(1), signed_in).await.unwrap();
    let disabled = event(member, AuditAction::TotpDisabled, NOW);
    assert!(!store.disable(member, Proof::TimeStep(100), disabled).await.unwrap());
    assert_eq!(rows(&pool, "totp").await, 3);
    assert!(store.disable(member, Proof::TimeStep(101), disabled).await.unwrap());
    assert_eq!(rows(&pool, "totp").await, 0);
    assert_eq!(rows(&pool, "pending_sign_in").await, 0);
    assert_eq!(actions(&pool).await[2..], ["totp.disabled"]);
}

#[sqlx::test]
async fn a_new_setup_link_removes_the_totp_the_recovery_codes_and_the_pending_sign_ins(pool: PgPool) {
    let (store, member) = with_totp(&pool).await;
    let signed_in = event(member, AuditAction::SignInSucceeded, NOW);
    store.sign_in(member, link(1), signed_in).await.unwrap();
    let created = event(member, AuditAction::SetupLinkCreated, NOW);
    store
        .replace_credentials(member, link(3), NOW + MINUTE, created)
        .await
        .unwrap();
    assert_eq!(rows(&pool, "totp").await, 0);
    assert_eq!(rows(&pool, "pending_sign_in").await, 0);
}

/// Runs the statement in a transaction that keeps its row locks until both requests wait for a lock.
async fn hold(pool: &PgPool, lock: &'static str) {
    let mut transaction = pool.begin().await.unwrap();
    sqlx::query(lock).execute(&mut *transaction).await.unwrap();
    lock_waits(pool, 2).await;
    transaction.commit().await.unwrap();
}

#[sqlx::test]
async fn disabling_totp_while_a_sign_in_finishes_does_not_deadlock(pool: PgPool) {
    let (store, member) = with_totp(&pool).await;
    let signed_in = event(member, AuditAction::SignInSucceeded, NOW);
    store.sign_in(member, link(1), signed_in).await.unwrap();
    let disabled = event(member, AuditAction::TotpDisabled, NOW);
    let ((), disable, finish) = tokio::join!(
        hold(&pool, "SELECT FROM recovery_code FOR UPDATE"),
        async {
            tokio::time::sleep(Duration::from_millis(100)).await;
            store.disable(member, Proof::TimeStep(101), disabled).await
        },
        async {
            tokio::time::sleep(Duration::from_millis(300)).await;
            store
                .finish_sign_in(link(1), Proof::TimeStep(102), link(5), signed_in)
                .await
        },
    );
    assert!(disable.unwrap());
    assert_eq!(finish.unwrap(), None);
}

#[sqlx::test]
async fn disabling_totp_twice_at_the_same_time_does_not_deadlock(pool: PgPool) {
    let (store, member) = with_totp(&pool).await;
    let disabled = event(member, AuditAction::TotpDisabled, NOW);
    let disable = |code| {
        let store = &store;
        async move {
            tokio::time::sleep(Duration::from_millis(100)).await;
            store.disable(member, Proof::RecoveryCode(link(code)), disabled).await
        }
    };
    let ((), first, second) = tokio::join!(hold(&pool, "SELECT FROM totp FOR UPDATE"), disable(11), disable(12));
    assert_ne!(first.unwrap(), second.unwrap());
}
