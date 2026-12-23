use std::sync::Mutex;

use domain::audit::AuditEvent;
use domain::identity::{INVITATION_LIFETIME, MailStatus};
use domain::shared::Role;

use super::*;
use crate::identity::membership::NewInvitation;
use crate::identity::tests::{InMemory, MINUTE, email, member_id, with_admin};
use crate::tests::block_on;

const CODE: &str = "code from google";
const SUBJECT: &str = "google subject 1";

/// A provider that accepts `CODE` and answers with `account`. The account keeps its own nonce when `fixed_nonce` is
/// set, otherwise it gets the nonce of the last authorization URL.
#[derive(Default)]
struct FakeGoogle {
    account: Mutex<Option<ProviderAccount>>,
    fixed_nonce: bool,
    last_nonce: Mutex<String>,
    redeemed_with: Mutex<Option<String>>,
    down: bool,
}

impl FakeGoogle {
    fn answering(email: &str) -> Self {
        let google = Self::default();
        *google.account.lock().unwrap() = Some(ProviderAccount {
            subject: SUBJECT.to_owned(),
            email: Some(email.to_owned()),
            email_verified: true,
            name: Some("Google Name".to_owned()),
            hosted_domain: Some("example.org".to_owned()),
            nonce: None,
        });
        google
    }

    fn change(&self, change: impl FnOnce(&mut ProviderAccount)) {
        change(self.account.lock().unwrap().as_mut().unwrap());
    }
}

impl OpenIdProvider for FakeGoogle {
    fn authorization_url<'a>(&'a self, state: &'a str, nonce: &'a str, verifier: &'a str) -> PortFuture<'a, String> {
        *self.last_nonce.lock().unwrap() = nonce.to_owned();
        let url = format!("https://google.test/auth?state={state}&challenge-of={verifier}");
        Box::pin(async move {
            if self.down {
                return Err(AppError::Unavailable("google".to_owned()));
            }
            Ok(url)
        })
    }

    fn redeem<'a>(&'a self, code: &'a str, verifier: &'a str) -> PortFuture<'a, Option<ProviderAccount>> {
        *self.redeemed_with.lock().unwrap() = Some(verifier.to_owned());
        let last_nonce = self.last_nonce.lock().unwrap().clone();
        let account = self.account.lock().unwrap().clone().map(|account| ProviderAccount {
            nonce: if self.fixed_nonce {
                account.nonce
            } else {
                Some(last_nonce)
            },
            ..account
        });
        Box::pin(async move { Ok(account.filter(|_| code == CODE)) })
    }
}

fn sign_in_with(google: FakeGoogle) -> (ProviderSignIn, Arc<InMemory>, Arc<FakeGoogle>) {
    let (_, ports) = with_admin();
    let google = Arc::new(google);
    let sign_in = ProviderSignIn::new(
        Provider::Google,
        google.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
    );
    (sign_in, ports, google)
}

fn admin_on_google() -> (ProviderSignIn, Arc<InMemory>, Arc<FakeGoogle>) {
    sign_in_with(FakeGoogle::answering(email().as_str()))
}

fn state_of(url: &str) -> String {
    url.split_once("state=")
        .and_then(|(_, rest)| rest.split_once('&'))
        .map(|(state, _)| state.to_owned())
        .unwrap()
}

fn finish(sign_in: &ProviderSignIn, started: &Started) -> Result<SignIn, AppError> {
    block_on(sign_in.finish(Some(&started.browser), &state_of(&started.url), CODE))
}

fn member_of(ports: &InMemory, session: &Token) -> MemberId {
    ports.state.lock().unwrap().sessions[&TokenSource::hash(ports, session)].member
}

#[test]
fn a_member_signs_in_with_google_and_the_account_is_linked_once() {
    let (sign_in, ports, _) = admin_on_google();

    for _ in 0..2 {
        let started = block_on(sign_in.start()).unwrap();
        let session = finish(&sign_in, &started).unwrap().token;
        assert_eq!(member_of(&ports, &session), member_id(0));
    }

    let state = ports.state.lock().unwrap();
    assert_eq!(state.identities.len(), 1);
    assert_eq!(state.identities[&(Provider::Google, SUBJECT.to_owned())], member_id(0));
    drop(state);
    assert_eq!(
        ports.events()[2..],
        [
            (Some(member_id(0)), AuditAction::ExternalIdentityLinked),
            (Some(member_id(0)), AuditAction::SignInSucceeded),
            (Some(member_id(0)), AuditAction::SignInSucceeded),
        ]
    );
}

#[test]
fn the_redeemed_code_uses_the_verifier_whose_challenge_went_to_google() {
    let (sign_in, _, google) = admin_on_google();
    let started = block_on(sign_in.start()).unwrap();
    finish(&sign_in, &started).unwrap();
    let verifier = google.redeemed_with.lock().unwrap().clone().unwrap();
    assert!(started.url.ends_with(&format!("challenge-of={verifier}")));
    assert_eq!(sign_in.provider(), Provider::Google);
}

#[test]
fn a_linked_account_signs_in_after_the_member_changes_the_google_email() {
    let (sign_in, ports, google) = admin_on_google();
    finish(&sign_in, &block_on(sign_in.start()).unwrap()).unwrap();
    google.change(|account| account.email = Some("renamed@example.org".to_owned()));

    let session = finish(&sign_in, &block_on(sign_in.start()).unwrap()).unwrap().token;
    assert_eq!(member_of(&ports, &session), member_id(0));
}

fn assert_fails_without_a_session(sign_in: &ProviderSignIn, ports: &InMemory, result: Result<SignIn, AppError>) {
    assert_eq!(result.err(), Some(AppError::Unauthenticated));
    let state = ports.state.lock().unwrap();
    assert!(state.sessions.is_empty());
    assert!(state.identities.is_empty());
    assert!(state.attempts.is_empty(), "the attempt is used up");
    drop(state);
    assert_eq!(sign_in.provider(), Provider::Google);
}

#[test]
fn an_unknown_email_signs_in_no_one_and_creates_no_member() {
    let (sign_in, ports, _) = sign_in_with(FakeGoogle::answering("stranger@example.org"));
    let result = finish(&sign_in, &block_on(sign_in.start()).unwrap());
    assert_fails_without_a_session(&sign_in, &ports, result);
    assert_eq!(ports.state.lock().unwrap().members.len(), 1);
    assert_eq!(ports.events()[2..], [(None, AuditAction::SignInFailed)]);
}

fn invite(ports: &InMemory, email: &str) {
    let email = Email::parse(email).unwrap();
    let invitation = NewInvitation {
        email: &email,
        role: Role::Editor,
        expires_at: ports.now() + INVITATION_LIFETIME,
        mail: MailStatus::NotSent,
    };
    let event = AuditEvent {
        member: Some(member_id(0)),
        action: AuditAction::InvitationCreated,
        occurred_at: ports.now(),
    };
    block_on(ports.invite(invitation, None, event)).unwrap();
}

#[test]
fn an_invited_person_who_signs_in_with_google_becomes_a_member_with_the_invited_role() {
    let (sign_in, ports, _) = sign_in_with(FakeGoogle::answering("guest@example.org"));
    invite(&ports, "guest@example.org");

    for _ in 0..2 {
        let session = finish(&sign_in, &block_on(sign_in.start()).unwrap()).unwrap();
        assert_eq!(member_of(&ports, &session.token), member_id(1));
    }

    let name = DisplayName::parse("Google Name").ok();
    let state = ports.state.lock().unwrap();
    assert_eq!(state.accepted, [(member_id(1), name, Role::Editor)]);
    assert_eq!(state.members[1].1, None);
    drop(state);
    assert_eq!(
        ports.events()[3..],
        [
            (Some(member_id(1)), AuditAction::InvitationAccepted),
            (Some(member_id(1)), AuditAction::ExternalIdentityLinked),
            (Some(member_id(1)), AuditAction::SignInSucceeded),
            (Some(member_id(1)), AuditAction::SignInSucceeded),
        ]
    );
}

#[test]
fn an_invited_person_whose_google_name_is_missing_or_invalid_joins_without_a_name() {
    for name in [None, Some("x".repeat(101))] {
        let (sign_in, ports, google) = sign_in_with(FakeGoogle::answering("guest@example.org"));
        invite(&ports, "guest@example.org");
        google.change(|account| account.name = name);

        finish(&sign_in, &block_on(sign_in.start()).unwrap()).unwrap();

        assert_eq!(ports.state.lock().unwrap().accepted[0].1, None);
    }
}

#[test]
fn a_google_account_with_another_email_or_an_expired_or_unproven_one_accepts_no_invitation() {
    let cases: [fn(&InMemory, &FakeGoogle); 3] = [
        |_, google| google.change(|account| account.email = Some("other@example.org".to_owned())),
        |_, google| google.change(|account| account.hosted_domain = None),
        |ports, _| ports.advance(INVITATION_LIFETIME),
    ];
    for prepare in cases {
        let (sign_in, ports, google) = sign_in_with(FakeGoogle::answering("guest@example.org"));
        invite(&ports, "guest@example.org");
        prepare(&ports, &google);
        let result = finish(&sign_in, &block_on(sign_in.start()).unwrap());
        assert_fails_without_a_session(&sign_in, &ports, result);
        assert_eq!(ports.state.lock().unwrap().accepted.len(), 0);
    }
}

#[test]
fn an_unverified_or_missing_or_invalid_email_signs_in_no_one() {
    let changes: [fn(&mut ProviderAccount); 3] = [
        |account| account.email_verified = false,
        |account| account.email = None,
        |account| account.email = Some("not an email".to_owned()),
    ];
    for change in changes {
        let (sign_in, ports, google) = admin_on_google();
        google.change(change);
        let result = finish(&sign_in, &block_on(sign_in.start()).unwrap());
        assert_fails_without_a_session(&sign_in, &ports, result);
    }
}

#[test]
fn a_verified_email_that_google_is_not_authoritative_for_links_no_member() {
    let (sign_in, ports, google) = admin_on_google();
    google.change(|account| account.hosted_domain = None);
    let result = finish(&sign_in, &block_on(sign_in.start()).unwrap());
    assert_fails_without_a_session(&sign_in, &ports, result);
    assert_eq!(ports.events()[2..], [(None, AuditAction::SignInFailed)]);
}

#[test]
fn a_gmail_address_links_the_member_without_hd() {
    let gmail = Email::parse("Member@Gmail.com").unwrap();
    let (sign_in, ports, google) = sign_in_with(FakeGoogle::answering("member@gmail.com"));
    let member = block_on(ports.administrator(&gmail)).unwrap();
    google.change(|account| account.hosted_domain = None);

    let session = finish(&sign_in, &block_on(sign_in.start()).unwrap()).unwrap().token;
    assert_eq!(member_of(&ports, &session), member);
}

#[test]
fn a_recovered_administrator_no_longer_signs_in_with_the_linked_account() {
    let (identity, ports) = with_admin();
    let google = Arc::new(FakeGoogle::answering(email().as_str()));
    let sign_in = ProviderSignIn::new(
        Provider::Google,
        google.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
    );
    finish(&sign_in, &block_on(sign_in.start()).unwrap()).unwrap();
    block_on(identity.create_admin(&email())).unwrap();
    google.change(|account| account.hosted_domain = None);

    let result = finish(&sign_in, &block_on(sign_in.start()).unwrap());
    assert_eq!(result.err(), Some(AppError::Unauthenticated));
}

#[test]
fn a_different_or_missing_nonce_signs_in_no_one() {
    for nonce in [Some("f".repeat(64)), None] {
        let (sign_in, ports, google) = sign_in_with(FakeGoogle {
            fixed_nonce: true,
            ..FakeGoogle::answering(email().as_str())
        });
        google.change(|account| account.nonce = nonce);
        let result = finish(&sign_in, &block_on(sign_in.start()).unwrap());
        assert_fails_without_a_session(&sign_in, &ports, result);
    }
}

#[test]
fn a_code_that_google_refuses_signs_in_no_one() {
    let (sign_in, ports, _) = admin_on_google();
    let started = block_on(sign_in.start()).unwrap();
    let result = block_on(sign_in.finish(Some(&started.browser), &state_of(&started.url), "forged"));
    assert_fails_without_a_session(&sign_in, &ports, result);
}

#[test]
fn a_callback_in_another_browser_or_with_another_state_signs_in_no_one() {
    let (sign_in, ports, _) = admin_on_google();
    let started = block_on(sign_in.start()).unwrap();
    let state = state_of(&started.url);
    let other_browser = Token::parse("e".repeat(64)).unwrap();

    for browser in [None, Some(&other_browser)] {
        assert_eq!(
            block_on(sign_in.finish(browser, &state, CODE)).err(),
            Some(AppError::Unauthenticated)
        );
    }
    let result = block_on(sign_in.finish(Some(&started.browser), "another state", CODE));
    assert_fails_without_a_session(&sign_in, &ports, result);
    assert_eq!(ports.events().len(), 2, "a callback without an attempt writes no event");
}

#[test]
fn an_attempt_works_once() {
    let (sign_in, _, _) = admin_on_google();
    let started = block_on(sign_in.start()).unwrap();
    finish(&sign_in, &started).unwrap();
    assert_eq!(finish(&sign_in, &started).err(), Some(AppError::Unauthenticated));
}

#[test]
fn an_attempt_expires_after_10_minutes_and_a_new_attempt_deletes_it() {
    let (sign_in, ports, _) = admin_on_google();
    let late = block_on(sign_in.start()).unwrap();
    ports.advance(9 * MINUTE);
    let in_time = block_on(sign_in.start()).unwrap();
    ports.advance(MINUTE);

    assert_eq!(finish(&sign_in, &late).err(), Some(AppError::Unauthenticated));
    assert!(finish(&sign_in, &in_time).is_ok());

    block_on(sign_in.start()).unwrap();
    ports.advance(10 * MINUTE);
    block_on(sign_in.start()).unwrap();
    assert_eq!(ports.state.lock().unwrap().attempts.len(), 1);
}

#[test]
fn each_use_case_passes_on_the_port_errors() {
    let google = FakeGoogle {
        down: true,
        ..FakeGoogle::answering(email().as_str())
    };
    let (sign_in, _, _) = sign_in_with(google);
    assert_eq!(
        block_on(sign_in.start()).err(),
        Some(AppError::Unavailable("google".to_owned()))
    );

    let (sign_in, ports, _) = admin_on_google();
    let started = block_on(sign_in.start()).unwrap();
    ports.state.lock().unwrap().down = true;
    let down = AppError::Unavailable("database".to_owned());
    assert_eq!(block_on(sign_in.start()).err(), Some(down.clone()));
    assert_eq!(finish(&sign_in, &started).err(), Some(down));
}
