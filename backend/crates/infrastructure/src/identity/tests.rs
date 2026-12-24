use std::sync::Arc;
use std::time::Duration;

use application::error::{AppError, PortFuture};
use application::identity::provider::{OpenIdProvider, ProviderAccount, ProviderSignIn, SignInAttempt};
use application::identity::{PasswordHasher, SignIn, TokenSource};
use domain::audit::AuditAction;
use domain::identity::{Client, CodeChallenge, CodeVerifier, Password, Provider, Token};
use sqlx::PgPool;

use super::*;
use crate::audit::PgAuditLog;
use crate::clock::SystemClock;

pub(super) const NOW: SystemTime = SystemTime::UNIX_EPOCH;
pub(super) const MINUTE: Duration = Duration::from_mins(1);
/// How long a test waits for a lock before it fails.
pub(super) const LOCK_WAIT: Duration = Duration::from_secs(30);

pub(super) fn email() -> Email {
    Email::parse("admin@example.com").unwrap()
}

pub(super) fn link(byte: u8) -> TokenHash {
    TokenHash([byte; 32])
}

pub(super) fn event(member: MemberId, action: AuditAction, occurred_at: SystemTime) -> AuditEvent {
    AuditEvent {
        member: Some(member),
        action,
        occurred_at,
    }
}

const fn administrator(member: MemberId) -> Session {
    Session {
        actor: Actor {
            member,
            role: Role::Administrator,
        },
        needs_mfa: false,
    }
}

pub(super) async fn actions(pool: &PgPool) -> Vec<String> {
    sqlx::query_scalar!("SELECT action FROM audit_event ORDER BY id")
        .fetch_all(pool)
        .await
        .unwrap()
}

/// The token hash of a web session of the member, which starts without an event.
pub(super) async fn own_session(store: &PgIdentityStore, member: MemberId) -> TokenHash {
    let token = TokenHash([*member.as_uuid().as_bytes(); 2].concat().try_into().unwrap());
    sqlx::query(
        "INSERT INTO session (token_hash, member_id, client, created_at, last_used_at)
         VALUES ($1, $2, 'web', now(), now()) ON CONFLICT DO NOTHING",
    )
    .bind(token.0.as_slice())
    .bind(member.as_uuid())
    .execute(&store.pool)
    .await
    .unwrap();
    token
}

/// Waits until this many requests to the test's database wait for a lock.
pub(super) async fn lock_waits(pool: &PgPool, count: i64) {
    let waiting = "SELECT count(*) FROM pg_stat_activity
                   WHERE datname = current_database() AND wait_event_type = 'Lock'";
    let all_wait = async {
        while sqlx::query_scalar::<_, i64>(waiting).fetch_one(pool).await.unwrap() < count {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    };
    tokio::time::timeout(LOCK_WAIT, all_wait).await.unwrap();
}

/// A member with the setup link `link(1)`, which expires a minute after `NOW`.
pub(super) async fn with_link(pool: &PgPool) -> (PgIdentityStore, MemberId) {
    let store = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);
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
    let first_factor = store.sign_in(member, link(2), signed_in).await.unwrap();
    assert_eq!(first_factor, FirstFactor::SignedIn);
    (store, member)
}

/// Starts the App session `link(8)` of the member, whose web session is `link(2)`.
async fn start_app_session(store: &PgIdentityStore, member: MemberId) {
    let challenge = CodeChallenge([7; 32]);
    let authorized = store.authorize_app(link(5), member, link(2), challenge, NOW + MINUTE);
    authorized.await.unwrap();
    let started = store.use_app_authorization(link(5), challenge, link(8), NOW);
    assert!(started.await.unwrap());
}

#[sqlx::test]
async fn administrator_creates_the_member_once(pool: PgPool) {
    let store = PgIdentityStore::new(pool, MfaPolicy::Optional);
    let first = store.administrator(&email()).await.unwrap();
    assert_eq!(store.administrator(&email()).await.unwrap(), first);
}

#[sqlx::test]
async fn administrator_refuses_the_email_of_a_member_with_another_role(pool: PgPool) {
    let store = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);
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
    let session = store
        .touch_session(link(2), Client::Web, NOW, NOW - MINUTE, NOW - MINUTE)
        .await
        .unwrap();
    assert_eq!(session.map(|session| session.actor.role), Some(Role::Editor));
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
    let store = PgIdentityStore::new(pool, MfaPolicy::Optional);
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
        .authorize_app(link(5), member, link(2), CodeChallenge([7; 32]), NOW + MINUTE)
        .await
        .unwrap();
    let created = event(member, AuditAction::SetupLinkCreated, NOW);
    store
        .replace_credentials(member, link(3), NOW + MINUTE, created)
        .await
        .unwrap();
    let used = store.use_app_authorization(link(5), CodeChallenge([7; 32]), link(7), NOW);
    assert!(!used.await.unwrap());
}

#[sqlx::test]
async fn an_app_authorization_code_works_once_before_it_expires(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    let challenge = CodeChallenge([7; 32]);
    store
        .authorize_app(link(5), member, link(2), challenge, NOW + MINUTE)
        .await
        .unwrap();
    store
        .authorize_app(link(6), member, link(2), challenge, NOW + MINUTE)
        .await
        .unwrap();

    let exchange = |code, challenge, now| store.use_app_authorization(link(code), challenge, link(7), now);
    assert!(exchange(5, challenge, NOW).await.unwrap());
    assert!(!exchange(5, challenge, NOW).await.unwrap());
    assert!(!exchange(6, challenge, NOW + MINUTE).await.unwrap());
    let session = store.touch_session(link(7), Client::App, NOW, NOW - MINUTE, NOW - MINUTE);
    assert_eq!(session.await.unwrap(), Some(administrator(member)));
    assert_eq!(actions(&pool).await[3..], ["sign_in.succeeded"]);
}

#[sqlx::test]
async fn a_reauthentication_renews_the_authentication_time_of_the_session(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    assert_eq!(store.authenticated_at(link(2)).await.unwrap(), Some(NOW));
    assert_eq!(store.authenticated_at(link(9)).await.unwrap(), None);
    let later = event(member, AuditAction::ReauthenticationSucceeded, NOW + MINUTE);
    store.reauthenticate(member, link(2), later).await.unwrap();
    assert_eq!(store.authenticated_at(link(2)).await.unwrap(), Some(NOW + MINUTE));
    assert_eq!(actions(&pool).await[3..], ["reauthentication.succeeded"]);
    let ended = store.reauthenticate(member, link(9), later).await;
    assert_eq!(ended, Err(AppError::Unauthenticated));
}

#[sqlx::test]
async fn an_app_session_takes_over_the_authentication_time_of_the_web_session(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    let challenge = CodeChallenge([7; 32]);
    let authorize = |code| store.authorize_app(link(code), member, link(2), challenge, NOW + 9 * MINUTE);
    let at = |minutes| event(member, AuditAction::ReauthenticationSucceeded, NOW + minutes * MINUTE);
    authorize(5).await.unwrap();
    let started = store.use_app_authorization(link(5), challenge, link(8), NOW + 5 * MINUTE);
    assert!(started.await.unwrap());
    assert_eq!(store.authenticated_at(link(8)).await.unwrap(), Some(NOW));

    let take_over = |code, member, at| store.reauthenticate_app(link(code), challenge, member, link(8), at);
    store.reauthenticate(member, link(2), at(6)).await.unwrap();
    authorize(6).await.unwrap();
    authorize(7).await.unwrap();
    assert!(take_over(6, member, at(7)).await.unwrap());
    assert!(!take_over(6, member, at(7)).await.unwrap(), "the code is used up");
    assert!(!take_over(7, member, at(9)).await.unwrap(), "the code expired");
    assert_eq!(store.authenticated_at(link(8)).await.unwrap(), Some(NOW + 6 * MINUTE));

    store.reauthenticate(member, link(8), at(8)).await.unwrap();
    authorize(4).await.unwrap();
    assert!(take_over(4, member, at(8)).await.unwrap());
    assert_eq!(store.authenticated_at(link(8)).await.unwrap(), Some(NOW + 8 * MINUTE));
}

#[sqlx::test]
async fn a_wrong_code_challenge_uses_the_code_up_and_starts_no_session(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    let challenge = CodeChallenge([7; 32]);
    store
        .authorize_app(link(5), member, link(2), challenge, NOW + MINUTE)
        .await
        .unwrap();
    for challenge in [CodeChallenge([8; 32]), challenge] {
        let used = store.use_app_authorization(link(5), challenge, link(7), NOW);
        assert!(!used.await.unwrap());
    }
    let session = store.touch_session(link(7), Client::App, NOW, NOW - MINUTE, NOW - MINUTE);
    assert_eq!(session.await.unwrap(), None);
}

#[sqlx::test]
async fn using_a_code_removes_the_expired_ones(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    let challenge = CodeChallenge([7; 32]);
    store
        .authorize_app(link(5), member, link(2), challenge, NOW)
        .await
        .unwrap();
    store
        .authorize_app(link(6), member, link(2), challenge, NOW + MINUTE)
        .await
        .unwrap();
    let used = store.use_app_authorization(link(9), challenge, link(7), NOW);
    assert!(!used.await.unwrap());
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
    start_app_session(&store, member).await;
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
async fn an_ended_app_session_no_longer_authenticates(pool: PgPool) {
    let (store, member) = with_session(&pool).await;
    start_app_session(&store, member).await;
    let before = NOW - MINUTE;

    store
        .end_session(link(8), event(member, AuditAction::SignedOut, NOW))
        .await
        .unwrap();

    assert_eq!(
        store
            .touch_session(link(8), Client::App, NOW, before, before)
            .await
            .unwrap(),
        None
    );
    assert_eq!(
        store
            .touch_session(link(2), Client::Web, NOW, before, before)
            .await
            .unwrap(),
        Some(administrator(member))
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
    let store = PgIdentityStore::new(pool, MfaPolicy::Optional);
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
    let store = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);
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
async fn a_new_setup_link_removes_the_linked_accounts(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    let linked = event(member, AuditAction::ExternalIdentityLinked, NOW);
    store.link(member, Provider::Google, "subject", linked).await.unwrap();
    let created = event(member, AuditAction::SetupLinkCreated, NOW);
    store
        .replace_credentials(member, link(3), NOW + MINUTE, created)
        .await
        .unwrap();
    assert_eq!(store.linked_member(Provider::Google, "subject").await.unwrap(), None);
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
    let error = PgIdentityStore::new(pool, MfaPolicy::Optional)
        .administrator(&email())
        .await
        .unwrap_err();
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

/// Answers every code with the account, with the nonce of the last authorization URL. The URL is the attempt's state.
struct FakeGoogle(std::sync::Mutex<ProviderAccount>);

impl FakeGoogle {
    fn change(&self, change: impl FnOnce(&mut ProviderAccount)) {
        change(&mut self.0.lock().unwrap());
    }
}

impl OpenIdProvider for FakeGoogle {
    fn authorization_url<'a>(&'a self, state: &'a str, nonce: &'a str, _: &'a str) -> PortFuture<'a, String> {
        self.change(|account| account.nonce = Some(nonce.to_owned()));
        Box::pin(async move { Ok(state.to_owned()) })
    }

    fn redeem<'a>(&'a self, _: &'a str, _: &'a str) -> PortFuture<'a, Option<ProviderAccount>> {
        let account = self.0.lock().unwrap().clone();
        Box::pin(async move { Ok(Some(account)) })
    }
}

/// Signing in with a Google account of `email()` in the Google Workspace domain `example.com`, with the stores on the
/// database.
fn google_sign_in(pool: &PgPool) -> (ProviderSignIn, Arc<FakeGoogle>) {
    let google = Arc::new(FakeGoogle(std::sync::Mutex::new(ProviderAccount {
        subject: "subject".to_owned(),
        email: Some(email().as_str().to_owned()),
        email_verified: true,
        name: None,
        hosted_domain: Some("example.com".to_owned()),
        nonce: None,
    })));
    let sign_in = ProviderSignIn::new(
        Provider::Google,
        google.clone(),
        Arc::new(PgIdentityStore::new(pool.clone(), MfaPolicy::Optional)),
        Arc::new(PgMemberStore::new(pool.clone())),
        Arc::new(PgAuditLog::new(pool.clone())),
        Arc::new(RandomTokens),
        Arc::new(SystemClock),
    );
    (sign_in, google)
}

async fn sign_in_with_google(sign_in: &ProviderSignIn) -> Result<SignIn, AppError> {
    let started = sign_in.start().await?;
    sign_in.finish(Some(&started.browser), &started.url, "code").await
}

async fn linked_accounts(pool: &PgPool) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM external_identity")
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn a_verified_google_email_without_hd_outside_gmail_links_no_member(pool: PgPool) {
    with_link(&pool).await;
    let (sign_in, google) = google_sign_in(&pool);
    google.change(|account| account.hosted_domain = None);
    assert_eq!(
        sign_in_with_google(&sign_in).await.err(),
        Some(AppError::Unauthenticated)
    );
    assert_eq!(linked_accounts(&pool).await, 0);
}

#[sqlx::test]
async fn a_linked_google_account_signs_in_by_its_subject(pool: PgPool) {
    with_link(&pool).await;
    let (sign_in, google) = google_sign_in(&pool);
    sign_in_with_google(&sign_in).await.unwrap();
    google.change(|account| {
        account.email = Some("renamed@example.org".to_owned());
        account.hosted_domain = None;
    });
    sign_in_with_google(&sign_in).await.unwrap();
    assert_eq!(linked_accounts(&pool).await, 1);
}

#[sqlx::test]
async fn a_recovered_administrator_no_longer_signs_in_with_the_linked_google_account(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    let (sign_in, google) = google_sign_in(&pool);
    sign_in_with_google(&sign_in).await.unwrap();
    let created = event(member, AuditAction::SetupLinkCreated, NOW);
    store
        .replace_credentials(member, link(3), NOW + MINUTE, created)
        .await
        .unwrap();
    google.change(|account| account.hosted_domain = None);
    assert_eq!(
        sign_in_with_google(&sign_in).await.err(),
        Some(AppError::Unauthenticated)
    );
}
