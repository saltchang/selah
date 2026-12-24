use application::identity::IdentityStore;
use domain::audit::AuditAction;
use domain::identity::Provider;
use sqlx::PgPool;

use super::super::tests::{MINUTE, NOW, actions, email, event, link, own_session, with_link};
use super::*;

const NO_OTHERS: OtherSignIns = OtherSignIns {
    sign_in_link: false,
    google: false,
};

fn name(raw: &str) -> PasskeyName {
    PasskeyName::parse(raw).unwrap()
}

fn credential(byte: u8) -> PasskeyCredential {
    PasskeyCredential {
        id: vec![byte; 16],
        public_key: format!("key {byte}"),
        uses: 0,
    }
}

/// Registers the passkey with the credential ID `[byte; 16]`.
async fn register(store: &PgIdentityStore, member: MemberId, byte: u8) -> PasskeyId {
    let registered = event(member, AuditAction::PasskeyRegistered, NOW);
    let session = own_session(store, member).await;
    let stored = store.register(member, session, name("Tablet"), credential(byte), registered);
    assert!(stored.await.unwrap());
    store.find(&[byte; 16]).await.unwrap().unwrap().id
}

async fn remove(store: &PgIdentityStore, member: MemberId, passkey: PasskeyId, others: OtherSignIns) -> Removal {
    let removed = event(member, AuditAction::PasskeyRemoved, NOW);
    store.remove(member, passkey, others, removed).await.unwrap()
}

#[sqlx::test]
async fn a_passkey_is_registered_once_and_listed(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    assert_eq!(store.registered(member).await.unwrap(), (email(), Vec::new()));
    let id = register(&store, member, 7).await;
    let again = event(member, AuditAction::PasskeyRegistered, NOW);
    assert!(
        !store
            .register(
                member,
                own_session(&store, member).await,
                name("Phone"),
                credential(7),
                again
            )
            .await
            .unwrap()
    );
    let expected = Passkey {
        id,
        name: name("Tablet"),
        created_at: NOW,
        last_used_at: None,
    };
    assert_eq!(store.passkeys(member).await.unwrap(), [expected]);
    assert_eq!(store.registered(member).await.unwrap(), (email(), vec![vec![7; 16]]));
    assert_eq!(store.find(&[8; 16]).await.unwrap(), None);
    assert_eq!(actions(&pool).await[1..], ["passkey.registered"]);
}

#[sqlx::test]
async fn a_sign_in_stores_the_uses_and_starts_a_session(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    let id = register(&store, member, 7).await;
    let later = NOW + MINUTE;
    let signed_in = event(member, AuditAction::SignInSucceeded, later);
    assert!(
        PasskeyStore::sign_in(&store, id, u32::MAX, link(5), signed_in)
            .await
            .unwrap()
    );
    let used = store.find(&[7; 16]).await.unwrap().unwrap();
    assert_eq!((used.member, used.credential.uses), (member, u32::MAX));
    assert_eq!(store.passkeys(member).await.unwrap()[0].last_used_at, Some(later));
    let session = store
        .touch_session(link(5), Client::Web, later, NOW, NOW)
        .await
        .unwrap();
    assert_eq!(session.map(|session| session.actor.member), Some(member));
    assert_eq!(actions(&pool).await[2..], ["sign_in.succeeded"]);

    let earlier = PasskeyStore::sign_in(&store, id, 1, link(4), signed_in);
    assert!(earlier.await.unwrap());
    let used = store.find(&[7; 16]).await.unwrap().unwrap();
    assert_eq!(used.credential.uses, u32::MAX);

    let gone = PasskeyId::new(uuid::Uuid::nil());
    assert!(
        !PasskeyStore::sign_in(&store, gone, 1, link(6), signed_in)
            .await
            .unwrap()
    );
}

#[sqlx::test]
async fn a_passkey_of_the_member_renews_the_authentication_time(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    let id = register(&store, member, 7).await;
    let session = own_session(&store, member).await;
    let verified = event(member, AuditAction::ReauthenticationSucceeded, NOW + MINUTE);
    let other = MemberId::new(uuid::Uuid::nil());
    sqlx::query("INSERT INTO member (id, email, role) VALUES ($1, 'other@example.org', 'administrator')")
        .bind(other.as_uuid())
        .execute(&pool)
        .await
        .unwrap();
    let signed_in = event(other, AuditAction::SignInSucceeded, NOW);
    IdentityStore::sign_in(&store, other, link(9), signed_in).await.unwrap();
    let refused = store.reauthenticate_with_passkey(other, id, 3, link(9), verified);
    assert!(!refused.await.unwrap());
    assert_eq!(store.find(&[7; 16]).await.unwrap().unwrap().credential.uses, 0);

    let accepted = store.reauthenticate_with_passkey(member, id, 3, session, verified);
    assert!(accepted.await.unwrap());
    assert_eq!(store.find(&[7; 16]).await.unwrap().unwrap().credential.uses, 3);
    assert_eq!(store.authenticated_at(session).await.unwrap(), Some(NOW + MINUTE));
    assert_eq!(actions(&pool).await.last().unwrap(), "reauthentication.succeeded");
}

#[sqlx::test]
async fn an_attempt_is_taken_once_before_it_expires(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    let attempt = |purpose| PasskeyAttempt {
        purpose,
        state: "state".to_owned(),
        expires_at: NOW + MINUTE,
    };
    let registration = attempt(PasskeyPurpose::Registration {
        member,
        name: name("Tablet"),
    });
    let reauthentication = attempt(PasskeyPurpose::Reauthentication { member });
    let sign_in = attempt(PasskeyPurpose::SignIn);
    store.start_attempt(link(1), registration.clone(), NOW).await.unwrap();
    store
        .start_attempt(link(5), reauthentication.clone(), NOW)
        .await
        .unwrap();
    assert_eq!(store.take_attempt(link(5), NOW).await.unwrap(), Some(reauthentication));
    store.start_attempt(link(2), sign_in.clone(), NOW).await.unwrap();
    assert_eq!(store.take_attempt(link(1), NOW).await.unwrap(), Some(registration));
    assert_eq!(store.take_attempt(link(1), NOW).await.unwrap(), None);
    assert_eq!(store.take_attempt(link(2), NOW + MINUTE).await.unwrap(), None);

    store.start_attempt(link(3), sign_in.clone(), NOW).await.unwrap();
    store.start_attempt(link(4), sign_in, NOW + MINUTE).await.unwrap();
    let left = sqlx::query_scalar::<_, i64>("SELECT count(*) FROM passkey_attempt");
    assert_eq!(left.fetch_one(&pool).await.unwrap(), 1);
}

#[sqlx::test]
async fn the_last_way_to_sign_in_is_not_removed(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    let first = register(&store, member, 7).await;
    let second = register(&store, member, 8).await;
    assert_eq!(remove(&store, member, first, NO_OTHERS).await, Removal::Removed);
    assert_eq!(remove(&store, member, first, NO_OTHERS).await, Removal::Unknown);
    assert_eq!(remove(&store, member, second, NO_OTHERS).await, Removal::LastSignIn);
    let stranger = MemberId::new(uuid::Uuid::nil());
    assert_eq!(remove(&store, stranger, second, NO_OTHERS).await, Removal::Unknown);
    assert_eq!(store.passkeys(member).await.unwrap().len(), 1);
    assert_eq!(actions(&pool).await[3..], ["passkey.removed"]);
}

#[sqlx::test]
async fn a_password_a_link_or_google_is_another_way_to_sign_in(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    let with_links = OtherSignIns {
        sign_in_link: true,
        google: false,
    };
    let with_google = OtherSignIns {
        sign_in_link: false,
        google: true,
    };
    let passkey = register(&store, member, 7).await;
    assert_eq!(remove(&store, member, passkey, with_google).await, Removal::LastSignIn);
    assert_eq!(remove(&store, member, passkey, with_links).await, Removal::Removed);

    let passkey = register(&store, member, 7).await;
    let linked = event(member, AuditAction::ExternalIdentityLinked, NOW);
    store.link(member, Provider::Google, "subject", linked).await.unwrap();
    assert_eq!(remove(&store, member, passkey, NO_OTHERS).await, Removal::LastSignIn);
    assert_eq!(remove(&store, member, passkey, with_google).await, Removal::Removed);

    let passkey = register(&store, member, 7).await;
    let set = event(member, AuditAction::PasswordSet, NOW);
    assert!(store.set_password(link(1), "hash", set).await.unwrap());
    assert_eq!(remove(&store, member, passkey, NO_OTHERS).await, Removal::Removed);
}

#[sqlx::test]
async fn two_removals_at_the_same_time_leave_one_passkey(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    let first = register(&store, member, 7).await;
    let second = register(&store, member, 8).await;
    let (one, other) = tokio::join!(
        remove(&store, member, first, NO_OTHERS),
        remove(&store, member, second, NO_OTHERS),
    );
    let mut removals = [one, other];
    removals.sort_by_key(|removal| *removal != Removal::Removed);
    assert_eq!(removals, [Removal::Removed, Removal::LastSignIn]);
}

#[sqlx::test]
async fn a_new_setup_link_removes_the_passkeys(pool: PgPool) {
    let (store, member) = with_link(&pool).await;
    register(&store, member, 7).await;
    let created = event(member, AuditAction::SetupLinkCreated, NOW);
    store
        .replace_credentials(member, link(3), NOW + MINUTE, created)
        .await
        .unwrap();
    assert_eq!(store.passkeys(member).await.unwrap(), []);
}
