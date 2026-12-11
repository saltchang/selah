use std::time::Duration;

use application::error::AppError;
use application::identity::provider::SignInAttempt;
use application::identity::{PasswordHasher, TokenSource};
use domain::audit::AuditAction;
use domain::identity::{Client, CodeChallenge, CodeVerifier, Password, Provider, Token};
use sqlx::PgPool;

use super::*;

const NOW: SystemTime = SystemTime::UNIX_EPOCH;
const MINUTE: Duration = Duration::from_mins(1);

fn email() -> Email {
    Email::parse("admin@example.com").unwrap()
}

fn link(byte: u8) -> TokenHash {
    TokenHash([byte; 32])
}

fn event(member: MemberId, action: AuditAction, occurred_at: SystemTime) -> AuditEvent {
    AuditEvent {
        member: Some(member),
        action,
        occurred_at,
    }
}

const fn administrator(member: MemberId) -> Actor {
    Actor {
        member,
        role: Role::Administrator,
    }
}

async fn actions(pool: &PgPool) -> Vec<String> {
    sqlx::query_scalar!("SELECT action FROM audit_event ORDER BY id")
        .fetch_all(pool)
        .await
        .unwrap()
}

/// A member with the setup link `link(1)`, which expires a minute after `NOW`.
async fn with_link(pool: &PgPool) -> (PgIdentityStore, MemberId) {
    let store = PgIdentityStore::new(pool.clone());
    let member = store.administrator(&email()).await.unwrap();
    let created = event(member, AuditAction::SetupLinkCreated, NOW);
    store
        .replace_credentials(member, link(1), NOW + MINUTE, created)
        .await
        .unwrap();
    (store, member)
}

/// A member with the password hash `hash` and the session `link(2)`, created at `NOW`.
async fn with_session(pool: &PgPool) -> (PgIdentityStore, MemberId) {
    let (store, member) = with_link(pool).await;
    let set = event(member, AuditAction::PasswordSet, NOW);
    assert!(store.set_password(link(1), "hash", set).await.unwrap());
    let signed_in = event(member, AuditAction::SignInSucceeded, NOW);
    store
        .start_session(member, link(2), Client::Web, signed_in)
        .await
        .unwrap();
    (store, member)
}

#[sqlx::test]
async fn administrator_creates_the_member_once(pool: PgPool) {
    let store = PgIdentityStore::new(pool);
    let first = store.administrator(&email()).await.unwrap();
    assert_eq!(store.administrator(&email()).await.unwrap(), first);
}

#[sqlx::test]
async fn administrator_refuses_the_email_of_a_member_with_another_role(pool: PgPool) {
    let store = PgIdentityStore::new(pool.clone());
    let member = store.administrator(&email()).await.unwrap();
    sqlx::query!("UPDATE member SET role = 'viewer' WHERE id = $1", member.as_uuid())
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(store.administrator(&email()).await, Err(AppError::Forbidden));
}

#[sqlx::test]
async fn a_session_tells_the_role_of_its_member(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    sqlx::query!("UPDATE member SET role = 'editor' WHERE id = $1", member.as_uuid())
        .execute(&pool)
        .await
        .unwrap();
    let actor = store
        .touch_session(link(2), Client::Web, NOW, NOW - MINUTE, NOW - MINUTE)
        .await
        .unwrap();
    assert_eq!(actor.map(|actor| actor.role), Some(Role::Editor));
}

#[sqlx::test]
async fn a_setup_link_sets_the_password_once(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    assert_eq!(store.setup_link_member(link(1), NOW).await.unwrap(), Some(member));

    let set = event(member, AuditAction::PasswordSet, NOW);
    assert!(store.set_password(link(1), "first", set).await.unwrap());
    assert!(!store.set_password(link(1), "second", set).await.unwrap());

    assert_eq!(store.setup_link_member(link(1), NOW).await.unwrap(), None);
    let credential = store.credential(&email()).await.unwrap().unwrap();
    assert_eq!(
        (credential.member, credential.password_hash.as_deref()),
        (member, Some("first"))
    );
    assert_eq!(actions(&pool).await, ["setup_link.created", "password.set"]);
}

#[sqlx::test]
async fn an_expired_setup_link_sets_no_password(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    assert_eq!(store.setup_link_member(link(1), NOW + MINUTE).await.unwrap(), None);
    let set = event(member, AuditAction::PasswordSet, NOW + MINUTE);
    assert!(!store.set_password(link(1), "hash", set).await.unwrap());
    assert_eq!(store.credential(&email()).await.unwrap().unwrap().password_hash, None);
    assert_eq!(actions(&pool).await, ["setup_link.created"]);
}

#[sqlx::test]
async fn an_unknown_setup_link_and_email_are_absent(pool: PgPool) {
    let store = PgIdentityStore::new(pool);
    assert_eq!(store.setup_link_member(link(9), NOW).await.unwrap(), None);
    assert!(store.credential(&email()).await.unwrap().is_none());
}

#[sqlx::test]
async fn a_new_setup_link_removes_the_password_the_sessions_and_the_earlier_link(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    let created = event(member, AuditAction::SetupLinkCreated, NOW);
    store
        .replace_credentials(member, link(3), NOW + MINUTE, created)
        .await
        .unwrap();
    store
        .replace_credentials(member, link(4), NOW + MINUTE, created)
        .await
        .unwrap();

    assert_eq!(store.credential(&email()).await.unwrap().unwrap().password_hash, None);
    assert_eq!(
        store
            .touch_session(link(2), Client::Web, NOW, NOW - MINUTE, NOW - MINUTE)
            .await
            .unwrap(),
        None
    );
    assert_eq!(store.setup_link_member(link(3), NOW).await.unwrap(), None);
    assert_eq!(store.setup_link_member(link(4), NOW).await.unwrap(), Some(member));
}

#[sqlx::test]
async fn a_new_setup_link_removes_the_app_authorization_codes(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    store
        .authorize_app(link(5), member, CodeChallenge([7; 32]), NOW + MINUTE)
        .await
        .unwrap();
    let created = event(member, AuditAction::SetupLinkCreated, NOW);
    store
        .replace_credentials(member, link(3), NOW + MINUTE, created)
        .await
        .unwrap();
    assert_eq!(store.use_app_authorization(link(5), NOW).await.unwrap(), None);
}

#[sqlx::test]
async fn an_app_authorization_code_works_once_before_it_expires(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    let challenge = CodeChallenge([7; 32]);
    store
        .authorize_app(link(5), member, challenge, NOW + MINUTE)
        .await
        .unwrap();
    store
        .authorize_app(link(6), member, challenge, NOW + MINUTE)
        .await
        .unwrap();

    assert_eq!(
        store.use_app_authorization(link(5), NOW).await.unwrap(),
        Some((member, challenge))
    );
    assert_eq!(store.use_app_authorization(link(5), NOW).await.unwrap(), None);
    assert_eq!(store.use_app_authorization(link(6), NOW + MINUTE).await.unwrap(), None);
}

#[sqlx::test]
async fn using_a_code_removes_the_expired_ones(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    let challenge = CodeChallenge([7; 32]);
    store.authorize_app(link(5), member, challenge, NOW).await.unwrap();
    store
        .authorize_app(link(6), member, challenge, NOW + MINUTE)
        .await
        .unwrap();
    assert_eq!(store.use_app_authorization(link(9), NOW).await.unwrap(), None);
    let codes = sqlx::query_scalar!(r#"SELECT count(*) AS "count!" FROM app_authorization"#)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(codes, 1);
}

#[sqlx::test]
async fn a_revoked_session_does_not_authenticate_and_reads_as_revoked(pool: PgPool) {
    let (store, _) = with_session(&pool).await;
    assert!(!store.session_revoked(link(2)).await.unwrap());
    sqlx::query("UPDATE session SET revoked_at = now()")
        .execute(&pool)
        .await
        .unwrap();
    let before = NOW - MINUTE;
    assert_eq!(
        store
            .touch_session(link(2), Client::Web, NOW, before, before)
            .await
            .unwrap(),
        None
    );
    assert!(store.session_revoked(link(2)).await.unwrap());
    assert!(!store.session_revoked(link(9)).await.unwrap());
}

#[sqlx::test]
async fn a_session_authenticates_only_its_client(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    let signed_in = event(member, AuditAction::SignInSucceeded, NOW);
    store
        .start_session(member, link(8), Client::App, signed_in)
        .await
        .unwrap();
    let before = NOW - MINUTE;
    assert_eq!(
        store
            .touch_session(link(8), Client::App, NOW, before, before)
            .await
            .unwrap(),
        Some(administrator(member))
    );
    assert_eq!(
        store
            .touch_session(link(8), Client::Web, NOW, before, before)
            .await
            .unwrap(),
        None
    );
    assert_eq!(
        store
            .touch_session(link(2), Client::App, NOW, before, before)
            .await
            .unwrap(),
        None
    );
}

#[sqlx::test]
async fn a_session_lasts_until_a_timeout_or_its_end(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    let before = NOW - MINUTE;
    let later = NOW + MINUTE;

    assert_eq!(
        store
            .touch_session(link(2), Client::Web, later, before, before)
            .await
            .unwrap(),
        Some(administrator(member))
    );
    assert_eq!(
        store
            .touch_session(link(2), Client::Web, later, before, NOW)
            .await
            .unwrap(),
        Some(administrator(member))
    );
    assert_eq!(
        store
            .touch_session(link(2), Client::Web, later, before, later)
            .await
            .unwrap(),
        None
    );
    assert_eq!(
        store
            .touch_session(link(2), Client::Web, later, NOW, before)
            .await
            .unwrap(),
        None
    );
    assert_eq!(
        store
            .touch_session(link(9), Client::Web, later, before, before)
            .await
            .unwrap(),
        None
    );

    let signed_out = event(member, AuditAction::SignedOut, later);
    store.end_session(link(2), signed_out).await.unwrap();
    assert_eq!(
        store
            .touch_session(link(2), Client::Web, later, before, before)
            .await
            .unwrap(),
        None
    );
    assert_eq!(
        actions(&pool).await,
        ["setup_link.created", "password.set", "sign_in.succeeded", "sign_out"]
    );
}

fn attempt(state: &str, expires_at: SystemTime) -> SignInAttempt {
    SignInAttempt {
        provider: Provider::Google,
        state: state.to_owned(),
        nonce: "nonce".to_owned(),
        verifier: "v".repeat(64),
        expires_at,
    }
}

#[sqlx::test]
async fn an_attempt_is_taken_once_before_it_expires(pool: PgPool) {
    let store = PgIdentityStore::new(pool);
    let first = attempt("first", NOW + 10 * MINUTE);
    store.start_provider_attempt(link(1), first.clone(), NOW).await.unwrap();
    store
        .start_provider_attempt(link(2), attempt("second", NOW + 10 * MINUTE), NOW)
        .await
        .unwrap();

    assert_eq!(store.take_provider_attempt(link(1), NOW).await.unwrap(), Some(first));
    assert_eq!(store.take_provider_attempt(link(1), NOW).await.unwrap(), None);
    assert_eq!(
        store.take_provider_attempt(link(2), NOW + 10 * MINUTE).await.unwrap(),
        None
    );
}

#[sqlx::test]
async fn a_new_attempt_deletes_the_expired_ones(pool: PgPool) {
    let store = PgIdentityStore::new(pool.clone());
    store
        .start_provider_attempt(link(1), attempt("old", NOW + MINUTE), NOW)
        .await
        .unwrap();
    store
        .start_provider_attempt(link(2), attempt("new", NOW + 12 * MINUTE), NOW + 2 * MINUTE)
        .await
        .unwrap();

    let states: Vec<String> = sqlx::query_scalar("SELECT state FROM provider_sign_in_attempt")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(states, ["new"]);
}

#[sqlx::test]
async fn an_account_links_to_one_member_once(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    assert_eq!(store.linked_member(Provider::Google, "subject").await.unwrap(), None);

    for _ in 0..2 {
        let linked = event(member, AuditAction::ExternalIdentityLinked, NOW);
        store.link(member, Provider::Google, "subject", linked).await.unwrap();
    }

    assert_eq!(
        store.linked_member(Provider::Google, "subject").await.unwrap(),
        Some(member)
    );
    let identities: i64 = sqlx::query_scalar("SELECT count(*) FROM external_identity")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(identities, 1);
    assert_eq!(actions(&pool).await, ["setup_link.created", "external_identity.linked"]);
}

#[sqlx::test]
async fn a_change_without_its_activity_record_is_rolled_back(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    let stranger = MemberId::new(uuid::Uuid::from_u128(1));
    let set = event(stranger, AuditAction::PasswordSet, NOW);
    assert!(store.set_password(link(1), "hash", set).await.is_err());
    assert_eq!(store.setup_link_member(link(1), NOW).await.unwrap(), Some(member));
    assert_eq!(store.credential(&email()).await.unwrap().unwrap().password_hash, None);
}

#[sqlx::test]
async fn a_closed_pool_is_unavailable(pool: PgPool) {
    pool.close().await;
    let error = PgIdentityStore::new(pool).administrator(&email()).await.unwrap_err();
    assert!(matches!(error, AppError::Unavailable(_)), "{error:?}");
}

#[test]
fn tokens_are_random_and_hash_to_sha_256() {
    let tokens = RandomTokens;
    assert_ne!(tokens.generate().expose(), tokens.generate().expose());
    let token = Token::parse("0".repeat(64)).unwrap();
    assert_eq!(
        tokens.hash(&token).0[..4],
        [0x60, 0xe0, 0x5b, 0xd1],
        "the SHA-256 of 64 zeros starts with 60e05bd1"
    );
}

#[test]
fn the_code_challenge_is_the_sha_256_of_the_verifier() {
    let verifier = CodeVerifier::parse("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk".to_owned()).unwrap();
    assert_eq!(
        RandomTokens.challenge(&verifier).0[..3],
        [0x13, 0xd3, 0x1e],
        "RFC 7636 appendix B: the challenge starts with E9Me in base64url"
    );
}

#[tokio::test]
async fn hashes_with_the_argon2id_parameters_of_the_design() {
    let password = Password::parse("correct horse battery".to_owned()).unwrap();
    let hash = Argon2Hasher::new().unwrap().hash(&password).await.unwrap();
    assert!(hash.starts_with("$argon2id$v=19$m=19456,t=2,p=1$"), "{hash}");
}

#[tokio::test]
async fn verifies_only_the_password_of_the_hash() {
    let hasher = Argon2Hasher::new().unwrap();
    let password = Password::parse("correct horse battery".to_owned()).unwrap();
    let other = Password::parse("incorrect horse battery".to_owned()).unwrap();
    let hash = hasher.hash(&password).await.unwrap();
    assert!(hasher.verify(&password, Some(&hash)).await.unwrap());
    assert!(!hasher.verify(&other, Some(&hash)).await.unwrap());
    assert!(!hasher.verify(&password, None).await.unwrap());
    assert!(hasher.verify(&password, Some("not a hash")).await.is_err());
}
