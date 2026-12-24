use std::time::Duration;

use application::error::AppError;
use application::identity::membership::MemberStore;
use application::identity::passkey::{OtherSignIns, PasskeyCredential, PasskeyStore, Removal};
use application::identity::{FirstFactor, IdentityStore, Proof, SignInLinkStore, TotpStore};
use domain::audit::AuditAction;
use domain::identity::{Client, CodeChallenge, MfaPolicy, PasskeyName, TokenHash};
use domain::shared::{MemberId, PasskeyId, Role, SignInAttemptId};
use sqlx::PgPool;

use super::membership::PgMemberStore;
use super::tests::{MINUTE, NOW, actions, email, event, link, lock_waits, own_session, with_link};
use super::{PgIdentityStore, remove_mfa_and_sessions};

const SEALED: [u8; 61] = [7; 61];
const OTHERS: OtherSignIns = OtherSignIns {
    sign_in_link: true,
    google: true,
};

/// A member with the role in a deployment that requires MFA.
async fn with_role(pool: &PgPool, role: Role) -> (PgIdentityStore, MemberId) {
    let (_, member) = with_link(pool).await;
    sqlx::query("UPDATE member SET role = $1 WHERE id = $2")
        .bind(role.as_str())
        .bind(member.as_uuid())
        .execute(pool)
        .await
        .unwrap();
    (PgIdentityStore::new(pool.clone(), MfaPolicy::Required), member)
}

async fn register(store: &PgIdentityStore, member: MemberId, byte: u8) -> PasskeyId {
    let credential = PasskeyCredential {
        id: vec![byte; 16],
        public_key: "key".to_owned(),
        uses: 0,
    };
    let registered = event(member, AuditAction::PasskeyRegistered, NOW);
    let name = PasskeyName::parse("Tablet").unwrap();
    let session = own_session(store, member).await;
    let stored = store.register(member, session, name, credential, registered);
    assert!(stored.await.unwrap());
    store.find(&[byte; 16]).await.unwrap().unwrap().id
}

/// Enables TOTP in the time step 100, with the recovery code `link(11)`.
async fn enable_totp(store: &PgIdentityStore, member: MemberId) {
    let session = own_session(store, member).await;
    store.enrol(member, session, SEALED.to_vec()).await.unwrap();
    let enabled = event(member, AuditAction::TotpEnabled, NOW);
    let codes = vec![link(11)];
    assert!(
        store
            .enable(member, session, SEALED.to_vec(), 100, codes, enabled)
            .await
            .unwrap()
    );
}

async fn sign_in(store: &PgIdentityStore, member: MemberId, token: TokenHash) -> Result<FirstFactor, AppError> {
    let signed_in = event(member, AuditAction::SignInSucceeded, NOW);
    IdentityStore::sign_in(store, member, token, signed_in).await
}

/// Whether the member of the web session `token` must set up MFA, or nothing when the session is not valid.
async fn needs_mfa(store: &PgIdentityStore, token: TokenHash) -> Option<bool> {
    let before = NOW - MINUTE;
    let session = store.touch_session(token, Client::Web, NOW, before, before).await;
    session.unwrap().map(|session| session.needs_mfa)
}

async fn remove(store: &PgIdentityStore, member: MemberId, passkey: PasskeyId) -> Removal {
    let removed = event(member, AuditAction::PasskeyRemoved, NOW);
    store.remove(member, passkey, OTHERS, removed).await.unwrap()
}

async fn disable(store: &PgIdentityStore, member: MemberId, proof: Proof) -> Result<bool, AppError> {
    let disabled = event(member, AuditAction::TotpDisabled, NOW);
    store.disable(member, proof, disabled).await
}

#[sqlx::test]
async fn only_an_administrator_or_an_editor_without_mfa_must_set_it_up(pool: PgPool) {
    for (role, needs, token) in [
        (Role::Administrator, true, 21),
        (Role::Editor, true, 22),
        (Role::Contributor, false, 23),
        (Role::Viewer, false, 24),
    ] {
        sqlx::query("UPDATE member SET role = 'administrator'")
            .execute(&pool)
            .await
            .unwrap();
        let (store, member) = with_role(&pool, role).await;
        let signed_in = sign_in(&store, member, link(token)).await;
        assert_eq!(signed_in, Ok(FirstFactor::SignedIn), "{role:?}");
        assert_eq!(needs_mfa(&store, link(token)).await, Some(needs), "{role:?}");
        let optional = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);
        assert_eq!(needs_mfa(&optional, link(token)).await, Some(false), "{role:?}");
    }
}

#[sqlx::test]
async fn a_passkey_or_enabled_totp_lets_the_session_through(pool: PgPool) {
    let (store, member) = with_role(&pool, Role::Editor).await;
    sign_in(&store, member, link(2)).await.unwrap();
    store.enrol(member, link(2), SEALED.to_vec()).await.unwrap();
    assert_eq!(needs_mfa(&store, link(2)).await, Some(true), "TOTP is not enabled yet");
    enable_totp(&store, member).await;
    assert_eq!(needs_mfa(&store, link(2)).await, Some(false));
    register(&store, member, 7).await;
    assert_eq!(disable(&store, member, Proof::TimeStep(101)).await, Ok(true));
    assert_eq!(needs_mfa(&store, link(2)).await, Some(false));
}

#[sqlx::test]
async fn a_member_whose_only_mfa_is_a_passkey_signs_in_with_it(pool: PgPool) {
    let (store, member) = with_role(&pool, Role::Administrator).await;
    register(&store, member, 7).await;
    assert_eq!(sign_in(&store, member, link(2)).await, Err(AppError::PasskeyRequired));
    assert_eq!(needs_mfa(&store, link(2)).await, None);
    assert_eq!(actions(&pool).await.last().unwrap(), "sign_in.failed");

    let optional = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);
    assert_eq!(sign_in(&optional, member, link(3)).await, Ok(FirstFactor::SignedIn));
    enable_totp(&store, member).await;
    for (store, token) in [(&store, 4), (&optional, 5)] {
        assert_eq!(sign_in(store, member, link(token)).await, Ok(FirstFactor::NeedsCode));
    }
}

#[sqlx::test]
async fn a_password_alone_does_not_verify_a_member_whose_only_mfa_is_a_passkey(pool: PgPool) {
    let (required, member) = with_role(&pool, Role::Administrator).await;
    let optional = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);
    sqlx::query("UPDATE member SET password_hash = 'hash'")
        .execute(&pool)
        .await
        .unwrap();
    let methods = async |store: &PgIdentityStore| {
        let methods = store.verification_methods(member).await.unwrap();
        assert_eq!(methods.email, email());
        (methods.password_hash.is_some(), methods.needs_code, methods.has_passkey)
    };
    assert_eq!(methods(&required).await, (true, false, false));
    register(&required, member, 7).await;
    assert_eq!(methods(&required).await, (false, false, true));
    assert_eq!(methods(&optional).await, (true, false, true));
    enable_totp(&required, member).await;
    assert_eq!(methods(&required).await, (true, true, true));
}

#[sqlx::test]
async fn a_viewer_with_a_passkey_signs_in_another_way(pool: PgPool) {
    let (store, member) = with_role(&pool, Role::Viewer).await;
    let passkey = register(&store, member, 7).await;
    assert_eq!(sign_in(&store, member, link(2)).await, Ok(FirstFactor::SignedIn));
    assert_eq!(remove(&store, member, passkey).await, Removal::Removed);
    enable_totp(&store, member).await;
    assert_eq!(disable(&store, member, Proof::TimeStep(101)).await, Ok(true));
}

#[sqlx::test]
async fn a_sign_in_link_that_needs_the_passkey_instead_is_used_up(pool: PgPool) {
    let (store, member) = with_role(&pool, Role::Editor).await;
    register(&store, member, 7).await;
    SignInLinkStore::start_attempt(&store, link(1), &email(), NOW + MINUTE)
        .await
        .unwrap();
    let attempt = sqlx::query_scalar("SELECT id FROM sign_in_attempt")
        .fetch_one(&pool)
        .await
        .unwrap();
    store.set_link(SignInAttemptId::new(attempt), link(2)).await.unwrap();
    let signed_in = event(member, AuditAction::SignInSucceeded, NOW);
    let first = store.use_link(link(1), link(2), link(3), signed_in).await;
    assert_eq!(first, Err(AppError::PasskeyRequired));
    let second = store.use_link(link(1), link(2), link(3), signed_in).await;
    assert_eq!(second, Ok(None));
    assert_eq!(needs_mfa(&store, link(3)).await, None);
}

#[sqlx::test]
async fn the_last_mfa_stays(pool: PgPool) {
    let (store, member) = with_role(&pool, Role::Editor).await;
    let passkey = register(&store, member, 7).await;
    assert_eq!(remove(&store, member, passkey).await, Removal::LastMfa);
    assert_eq!(store.passkeys(member).await.unwrap().len(), 1);

    enable_totp(&store, member).await;
    assert_eq!(remove(&store, member, passkey).await, Removal::Removed);
    let recovery = Proof::RecoveryCode(link(11));
    assert_eq!(disable(&store, member, recovery).await, Err(AppError::LastMfa));
    let status = store.status(member).await.unwrap();
    assert_eq!((status.enabled, status.recovery_codes_left), (true, 1));

    let optional = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);
    assert_eq!(disable(&optional, member, recovery).await, Ok(true));
}

#[sqlx::test]
async fn removing_both_mfa_at_the_same_time_leaves_one(pool: PgPool) {
    let (store, member) = with_role(&pool, Role::Administrator).await;
    let passkey = register(&store, member, 7).await;
    enable_totp(&store, member).await;
    let (removal, disabling) = tokio::join!(
        remove(&store, member, passkey),
        disable(&store, member, Proof::TimeStep(101)),
    );
    let outcome = (removal, disabling);
    assert!(
        outcome == (Removal::Removed, Err(AppError::LastMfa)) || outcome == (Removal::LastMfa, Ok(true)),
        "{outcome:?}"
    );
}

#[sqlx::test]
async fn a_reset_removes_all_mfa_and_every_session_of_the_member(pool: PgPool) {
    let (store, member) = with_role(&pool, Role::Editor).await;
    let administrator = sqlx::query_scalar(
        "INSERT INTO member (email, role) VALUES ('admin@example.org', 'administrator') RETURNING id",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let administrator = MemberId::new(administrator);
    for (member, token) in [(administrator, 2), (member, 3), (member, 4)] {
        sign_in(&store, member, link(token)).await.unwrap();
    }
    register(&store, administrator, 8).await;
    register(&store, member, 7).await;
    enable_totp(&store, member).await;
    assert_eq!(sign_in(&store, member, link(5)).await, Ok(FirstFactor::NeedsCode));

    let members = PgMemberStore::new(pool.clone());
    let reset = event(administrator, AuditAction::MfaReset, NOW);
    assert_eq!(members.reset_mfa(member, reset).await, Ok(true));

    let status = store.status(member).await.unwrap();
    assert_eq!((status.enabled, status.recovery_codes_left), (false, 0));
    assert_eq!(store.passkeys(member).await.unwrap().len(), 0);
    for token in [3, 4, 5] {
        assert_eq!(needs_mfa(&store, link(token)).await, None);
    }
    assert_eq!(
        needs_mfa(&store, link(2)).await,
        Some(false),
        "the administrator stays signed in"
    );
    assert_eq!(store.passkeys(administrator).await.unwrap().len(), 1);
    let (actor, target): (uuid::Uuid, uuid::Uuid) =
        sqlx::query_as("SELECT member_id, target_id FROM audit_event WHERE action = 'mfa.reset'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!((actor, target), (administrator.as_uuid(), member.as_uuid()));

    assert_eq!(sign_in(&store, member, link(6)).await, Ok(FirstFactor::SignedIn));
    assert_eq!(needs_mfa(&store, link(6)).await, Some(true));
}

#[sqlx::test]
async fn a_reset_of_an_unknown_member_changes_nothing(pool: PgPool) {
    let (_, administrator) = with_role(&pool, Role::Administrator).await;
    let before = actions(&pool).await;
    let reset = event(administrator, AuditAction::MfaReset, NOW);
    let unknown = MemberId::new(uuid::Uuid::from_u128(9));
    let members = PgMemberStore::new(pool.clone());
    assert_eq!(members.reset_mfa(unknown, reset).await, Ok(false));
    assert_eq!(actions(&pool).await, before);
}

/// Resets the MFA of the member. The reset commits once this many other requests wait for a lock.
async fn reset_when_requests_wait(pool: &PgPool, member: MemberId, requests: i64) {
    let mut transaction = pool.begin().await.unwrap();
    assert!(remove_mfa_and_sessions(&mut transaction, member).await.unwrap());
    lock_waits(pool, requests).await;
    transaction.commit().await.unwrap();
}

/// Runs the request after a reset took its locks.
async fn during_a_reset<T>(request: impl Future<Output = T>) -> T {
    tokio::time::sleep(Duration::from_millis(100)).await;
    request.await
}

/// Issue #126.
#[sqlx::test]
async fn a_request_that_a_reset_overtakes_sets_up_no_mfa(pool: PgPool) {
    let (store, member) = with_role(&pool, Role::Editor).await;
    let session = own_session(&store, member).await;
    let credential = PasskeyCredential {
        id: vec![7; 16],
        public_key: "key".to_owned(),
        uses: 0,
    };
    let name = PasskeyName::parse("Tablet").unwrap();
    let registered = event(member, AuditAction::PasskeyRegistered, NOW);
    let ((), enrolled, passkey) = tokio::join!(
        reset_when_requests_wait(&pool, member, 2),
        during_a_reset(store.enrol(member, session, SEALED.to_vec())),
        during_a_reset(store.register(member, session, name, credential, registered)),
    );
    assert_eq!(enrolled, Err(AppError::Unauthenticated));
    assert_eq!(passkey, Err(AppError::Unauthenticated));

    let session = own_session(&store, member).await;
    store.enrol(member, session, SEALED.to_vec()).await.unwrap();
    let enabled = event(member, AuditAction::TotpEnabled, NOW);
    let ((), enabled) = tokio::join!(
        reset_when_requests_wait(&pool, member, 1),
        during_a_reset(store.enable(member, session, SEALED.to_vec(), 100, vec![link(11)], enabled)),
    );
    assert_eq!(enabled, Err(AppError::Unauthenticated));

    assert_eq!(store.passkeys(member).await.unwrap(), []);
    for is_enabled in [true, false] {
        assert_eq!(store.sealed_secret(member, is_enabled).await.unwrap(), None);
    }
    assert_eq!(actions(&pool).await, ["setup_link.created"]);
}

/// Issue #126.
#[sqlx::test]
async fn an_app_sign_in_that_a_reset_overtakes_starts_no_session(pool: PgPool) {
    let (store, member) = with_role(&pool, Role::Editor).await;
    let challenge = CodeChallenge([7; 32]);
    let session = own_session(&store, member).await;
    let ((), authorized) = tokio::join!(
        reset_when_requests_wait(&pool, member, 1),
        during_a_reset(store.authorize_app(link(5), member, session, challenge, NOW + MINUTE)),
    );
    assert_eq!(authorized, Err(AppError::Unauthenticated));

    let session = own_session(&store, member).await;
    store
        .authorize_app(link(6), member, session, challenge, NOW + MINUTE)
        .await
        .unwrap();
    let ((), started) = tokio::join!(
        reset_when_requests_wait(&pool, member, 1),
        during_a_reset(store.use_app_authorization(link(6), challenge, link(7), NOW)),
    );
    assert_eq!(started, Ok(false));
    let sessions = sqlx::query_scalar::<_, i64>("SELECT count(*) FROM session");
    assert_eq!(sessions.fetch_one(&pool).await.unwrap(), 0);
}
