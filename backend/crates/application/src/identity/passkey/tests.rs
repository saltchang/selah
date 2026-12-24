use domain::identity::{Client, MfaPolicy};
use uuid::Uuid;

use super::super::tests::{InMemory, MINUTE, Session, StoredTotp, email, index_of, member_id, with_admin};
use super::super::{FirstFactor, Identity};
use super::*;
use crate::tests::block_on;

const NO_OTHERS: OtherSignIns = OtherSignIns {
    sign_in_link: false,
    google: false,
};

impl PasskeyStore for InMemory {
    fn passkeys(&self, member: MemberId) -> PortFuture<'_, Vec<Passkey>> {
        self.respond(move |state| {
            let own = state.passkeys.iter().filter(|(stored, _)| stored.member == member);
            own.map(|(_, passkey)| passkey.clone()).collect()
        })
    }

    fn registered(&self, member: MemberId) -> PortFuture<'_, (Email, Vec<Vec<u8>>)> {
        self.respond(move |state| {
            let own = state.passkeys.iter().filter(|(stored, _)| stored.member == member);
            let ids = own.map(|(stored, _)| stored.credential.id.clone()).collect();
            (state.members[index_of(member)].0.clone(), ids)
        })
    }

    fn start_attempt(&self, browser: TokenHash, attempt: PasskeyAttempt, now: SystemTime) -> PortFuture<'_, ()> {
        self.respond(move |state| {
            state.passkey_attempts.retain(|_, attempt| attempt.expires_at > now);
            state.passkey_attempts.insert(browser, attempt);
        })
    }

    fn take_attempt(&self, browser: TokenHash, now: SystemTime) -> PortFuture<'_, Option<PasskeyAttempt>> {
        self.respond(move |state| {
            let attempt = state.passkey_attempts.remove(&browser)?;
            (attempt.expires_at > now).then_some(attempt)
        })
    }

    fn register(
        &self,
        member: MemberId,
        session: TokenHash,
        name: PasskeyName,
        credential: PasskeyCredential,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.respond_as(session, move |state| {
            if state
                .passkeys
                .iter()
                .any(|(stored, _)| stored.credential.id == credential.id)
            {
                return false;
            }
            let id = PasskeyId::new(Uuid::from_u128(u128::from(credential.id[0])));
            let passkey = Passkey {
                id,
                name,
                created_at: event.occurred_at,
                last_used_at: None,
            };
            let stored = StoredPasskey { id, member, credential };
            state.passkeys.push((stored, passkey));
            state.events.push((event.member, event.action));
            true
        })
    }

    fn find<'a>(&'a self, credential_id: &'a [u8]) -> PortFuture<'a, Option<StoredPasskey>> {
        self.respond(move |state| {
            let mut stored = state.passkeys.iter().map(|(stored, _)| stored);
            stored.find(|stored| stored.credential.id == credential_id).cloned()
        })
    }

    fn sign_in(&self, passkey: PasskeyId, uses: u32, session: TokenHash, event: AuditEvent) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            let races = state.link_races;
            let mut passkeys = state.passkeys.iter_mut().filter(|_| !races);
            let Some((stored, shown)) = passkeys.find(|(stored, _)| stored.id == passkey) else {
                return false;
            };
            stored.credential.uses = uses;
            shown.last_used_at = Some(event.occurred_at);
            let session_of_member = Session::new(stored.member, Client::Web, event);
            state.sessions.insert(session, session_of_member);
            state.events.push((event.member, event.action));
            true
        })
    }

    fn reauthenticate_with_passkey(
        &self,
        member: MemberId,
        passkey: PasskeyId,
        uses: u32,
        session: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.respond_as(session, move |state| {
            let races = state.link_races;
            let mut passkeys = state.passkeys.iter_mut().filter(|_| !races);
            let own = passkeys.find(|(stored, _)| stored.id == passkey && stored.member == member);
            let Some((stored, shown)) = own else {
                return false;
            };
            stored.credential.uses = uses;
            shown.last_used_at = Some(event.occurred_at);
            state.reauthenticate(session, event);
            true
        })
    }

    fn remove(
        &self,
        member: MemberId,
        passkey: PasskeyId,
        others: OtherSignIns,
        event: AuditEvent,
    ) -> PortFuture<'_, Removal> {
        self.respond(move |state| {
            let own = |stored: &StoredPasskey| stored.member == member;
            if !state
                .passkeys
                .iter()
                .any(|(stored, _)| own(stored) && stored.id == passkey)
            {
                return Removal::Unknown;
            }
            let has_password = state.members[index_of(member)].1.is_some();
            let has_another = state.passkeys.iter().filter(|(stored, _)| own(stored)).count() > 1;
            if !(has_password || has_another || others.sign_in_link) {
                return Removal::LastSignIn;
            }
            let has_totp = state.totps.get(&member).is_some_and(|totp| totp.enabled);
            if state.requires_mfa() && !has_totp && !has_another {
                return Removal::LastMfa;
            }
            state.passkeys.retain(|(stored, _)| stored.id != passkey);
            state.events.push((event.member, event.action));
            Removal::Removed
        })
    }
}

/// An authenticator whose answers are `<member> <credential> <state> <uses>`. It refuses an answer to another state.
impl PasskeyVerifier for InMemory {
    fn start_registration(
        &self,
        member: MemberId,
        email: &Email,
        registered: Vec<Vec<u8>>,
    ) -> Result<PasskeyChallenge, AppError> {
        Ok(PasskeyChallenge {
            options: format!("{} {} {registered:?}", index_of(member), email.as_str()),
            state: "registration".to_owned(),
        })
    }

    fn finish_registration(&self, state: &str, answer: &str) -> Result<Option<PasskeyCredential>, AppError> {
        Ok(parsed(answer)
            .filter(|(_, answered, _)| answered == state)
            .map(|(claim, _, uses)| PasskeyCredential {
                id: claim.credential_id,
                public_key: "key".to_owned(),
                uses,
            }))
    }

    fn start_sign_in(&self, allowed: &[Vec<u8>]) -> Result<PasskeyChallenge, AppError> {
        Ok(PasskeyChallenge {
            options: format!("{allowed:?}"),
            state: "sign-in".to_owned(),
        })
    }

    fn claim(&self, answer: &str) -> Option<PasskeyClaim> {
        parsed(answer).map(|(claim, _, _)| claim)
    }

    fn finish_sign_in(
        &self,
        state: &str,
        answer: &str,
        credential: &PasskeyCredential,
    ) -> Result<Option<u32>, AppError> {
        Ok(parsed(answer)
            .filter(|(_, answered, uses)| answered == state && *uses > credential.uses)
            .map(|(_, _, uses)| uses))
    }
}

fn parsed(answer: &str) -> Option<(PasskeyClaim, String, u32)> {
    let [member, credential, state, uses] = answer.split(' ').collect::<Vec<_>>().try_into().ok()?;
    let claim = PasskeyClaim {
        member: member_id(member.parse().ok()?),
        credential_id: vec![credential.parse().ok()?],
    };
    Some((claim, state.to_owned(), uses.parse().ok()?))
}

fn name(raw: &str) -> PasskeyName {
    PasskeyName::parse(raw).unwrap()
}

fn passkey_id(credential: u8) -> PasskeyId {
    PasskeyId::new(Uuid::from_u128(u128::from(credential)))
}

fn passkeys_of(ports: &Arc<InMemory>, others: OtherSignIns) -> Passkeys {
    Passkeys::new(
        ports.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
        others,
    )
}

/// The administrator `member_id(0)`, who has a password.
pub(in crate::identity) fn with_member() -> (Passkeys, Identity, Arc<InMemory>) {
    let (identity, ports) = with_admin();
    (passkeys_of(&ports, NO_OTHERS), identity, ports)
}

pub(in crate::identity) fn register(passkeys: &Passkeys, ports: &InMemory, credential: u8) -> Result<(), AppError> {
    let started = block_on(passkeys.start_registration(member_id(0), name("Tablet"))).unwrap();
    let answer = format!("0 {credential} registration 0");
    let session = ports.own_session(member_id(0));
    block_on(passkeys.finish_registration(member_id(0), &session, &started.browser, &answer))
}

fn sign_in(passkeys: &Passkeys, answer: &str) -> Result<Token, AppError> {
    let started = block_on(passkeys.start_sign_in()).unwrap();
    assert_eq!(started.options, "[]");
    block_on(passkeys.finish_sign_in(&started.browser, answer))
}

fn last_event(ports: &InMemory) -> (Option<MemberId>, AuditAction) {
    *ports.events().last().unwrap()
}

#[test]
fn a_member_registers_a_named_passkey_and_signs_in_with_it() {
    let (passkeys, identity, ports) = with_member();
    let registered_at = ports.now();
    register(&passkeys, &ports, 7).unwrap();
    assert_eq!(last_event(&ports), (Some(member_id(0)), AuditAction::PasskeyRegistered));
    let mut expected = Passkey {
        id: passkey_id(7),
        name: name("Tablet"),
        created_at: registered_at,
        last_used_at: None,
    };
    assert_eq!(block_on(passkeys.list(member_id(0))), Ok(vec![expected.clone()]));

    ports.advance(MINUTE);
    let session = sign_in(&passkeys, "0 7 sign-in 1").unwrap();
    let actor = block_on(identity.authenticate(&session, Client::Web)).unwrap();
    assert_eq!(actor.member, member_id(0));
    assert_eq!(last_event(&ports), (Some(member_id(0)), AuditAction::SignInSucceeded));
    expected.last_used_at = Some(registered_at + MINUTE);
    assert_eq!(block_on(passkeys.list(member_id(0))), Ok(vec![expected]));
    assert_eq!(block_on(passkeys.list(member_id(1))), Ok(Vec::new()));
}

#[test]
fn a_passkey_signs_in_a_member_who_enabled_totp_without_a_code() {
    let (passkeys, identity, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    let totp = StoredTotp {
        sealed: Vec::new(),
        enabled: true,
        last_time_step: 0,
        recovery_codes: Vec::new(),
    };
    ports.state.lock().unwrap().totps.insert(member_id(0), totp);
    let with_password = block_on(identity.sign_in(&email(), &super::super::tests::right())).unwrap();
    assert_eq!(with_password.next, FirstFactor::NeedsCode);
    let session = sign_in(&passkeys, "0 7 sign-in 1").unwrap();
    assert!(block_on(identity.authenticate(&session, Client::Web)).is_ok());
}

#[test]
fn a_registration_names_the_member_and_the_passkeys_that_the_member_has() {
    let (passkeys, _, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    let started = block_on(passkeys.start_registration(member_id(0), name("Phone"))).unwrap();
    assert_eq!(started.options, format!("0 {} [[7]]", email().as_str()));
}

/// Issue #126: an administrator resets the member's MFA while the request runs.
#[test]
fn a_session_that_ended_registers_no_passkey() {
    let (passkeys, _, ports) = with_member();
    let session = ports.own_session(member_id(0));
    let started = block_on(passkeys.start_registration(member_id(0), name("Tablet"))).unwrap();
    ports.state.lock().unwrap().sessions.clear();
    let finished = passkeys.finish_registration(member_id(0), &session, &started.browser, "0 7 registration 0");
    assert_eq!(block_on(finished), Err(AppError::Unauthenticated));
    assert_eq!(block_on(passkeys.list(member_id(0))), Ok(Vec::new()));
}

#[test]
fn a_registered_passkey_is_not_registered_again() {
    let (passkeys, _, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    assert_eq!(register(&passkeys, &ports, 7), Err(AppError::Conflict));
}

#[test]
fn a_registration_answers_its_own_challenge_once_and_in_5_minutes() {
    let (passkeys, _, ports) = with_member();
    let start = || {
        block_on(passkeys.start_registration(member_id(0), name("Tablet")))
            .unwrap()
            .browser
    };
    let finish = |member, browser: &Token, answer: &str| {
        block_on(passkeys.finish_registration(member, &ports.own_session(member), browser, answer))
    };
    let refused = Err(AppError::PasskeyRefused);

    assert_eq!(finish(member_id(0), &start(), "0 7 other 0"), refused);
    assert_eq!(finish(member_id(1), &start(), "0 7 registration 0"), refused);
    let sign_in = block_on(passkeys.start_sign_in()).unwrap().browser;
    assert_eq!(finish(member_id(0), &sign_in, "0 7 sign-in 0"), refused);
    let expired = start();
    ports.advance(5 * MINUTE);
    assert_eq!(finish(member_id(0), &expired, "0 7 registration 0"), refused);

    let browser = start();
    ports.advance(4 * MINUTE);
    assert_eq!(finish(member_id(0), &browser, "0 7 registration 0"), Ok(()));
    assert_eq!(finish(member_id(0), &browser, "0 8 registration 0"), refused);
}

#[test]
fn the_same_answer_does_not_sign_in_twice() {
    let (passkeys, _, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    let browser = block_on(passkeys.start_sign_in()).unwrap().browser;
    assert!(block_on(passkeys.finish_sign_in(&browser, "0 7 sign-in 1")).is_ok());
    assert_eq!(
        block_on(passkeys.finish_sign_in(&browser, "0 7 sign-in 1")),
        Err(AppError::Unauthenticated)
    );
    assert_eq!(sign_in(&passkeys, "0 7 sign-in 1"), Err(AppError::Unauthenticated));
}

#[test]
fn a_refused_answer_is_a_failed_sign_in_of_the_passkeys_member() {
    let (passkeys, _, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    let known = Some(member_id(0));
    for (answer, member) in [
        ("not an answer", None),
        ("0 9 sign-in 1", None),
        ("1 7 sign-in 1", None),
        ("0 7 other 1", known),
    ] {
        assert_eq!(sign_in(&passkeys, answer), Err(AppError::Unauthenticated), "{answer}");
        assert_eq!(last_event(&ports), (member, AuditAction::SignInFailed), "{answer}");
    }
    ports.state.lock().unwrap().link_races = true;
    assert_eq!(sign_in(&passkeys, "0 7 sign-in 1"), Err(AppError::Unauthenticated));
    assert_eq!(last_event(&ports), (known, AuditAction::SignInFailed));
}

#[test]
fn a_registration_or_an_expired_challenge_does_not_sign_in() {
    let (passkeys, _, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    let registration = block_on(passkeys.start_registration(member_id(0), name("Phone"))).unwrap();
    let expired = block_on(passkeys.start_sign_in()).unwrap();
    ports.advance(5 * MINUTE);
    for browser in [registration.browser, expired.browser] {
        assert_eq!(
            block_on(passkeys.finish_sign_in(&browser, "0 7 sign-in 1")),
            Err(AppError::Unauthenticated)
        );
    }
}

#[test]
fn only_the_passkeys_that_are_left_sign_in() {
    let (passkeys, _, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    register(&passkeys, &ports, 8).unwrap();
    assert_eq!(block_on(passkeys.remove(member_id(0), passkey_id(7))), Ok(()));
    assert_eq!(last_event(&ports), (Some(member_id(0)), AuditAction::PasskeyRemoved));
    assert_eq!(sign_in(&passkeys, "0 7 sign-in 1"), Err(AppError::Unauthenticated));
    assert!(sign_in(&passkeys, "0 8 sign-in 1").is_ok());
    for (member, credential) in [(0, 7), (1, 8)] {
        assert_eq!(
            block_on(passkeys.remove(member_id(member), passkey_id(credential))),
            Err(AppError::NotFound)
        );
    }
}

#[test]
fn the_last_way_to_sign_in_stays() {
    let (passkeys, _, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    ports.state.lock().unwrap().members[0].1 = None;
    assert_eq!(
        block_on(passkeys.remove(member_id(0), passkey_id(7))),
        Err(AppError::Conflict)
    );
    let with_links = OtherSignIns {
        sign_in_link: true,
        google: false,
    };
    let passkeys = passkeys_of(&ports, with_links);
    assert_eq!(block_on(passkeys.remove(member_id(0), passkey_id(7))), Ok(()));
}

#[test]
fn the_last_mfa_stays() {
    let (passkeys, _, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    ports.state.lock().unwrap().mfa = Some(MfaPolicy::Required);
    assert_eq!(
        block_on(passkeys.remove(member_id(0), passkey_id(7))),
        Err(AppError::LastMfa)
    );
}

#[test]
fn create_admin_removes_the_passkeys_of_the_administrator() {
    let (passkeys, identity, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    block_on(identity.create_admin(&email())).unwrap();
    assert_eq!(block_on(passkeys.list(member_id(0))), Ok(Vec::new()));
}

#[test]
fn a_store_that_is_down_is_reported() {
    let (passkeys, _, ports) = with_member();
    let browser = block_on(passkeys.start_sign_in()).unwrap().browser;
    ports.state.lock().unwrap().down = true;
    let down = AppError::Unavailable("database".to_owned());
    let member = member_id(0);
    assert_eq!(block_on(passkeys.list(member)), Err(down.clone()));
    assert_eq!(
        block_on(passkeys.start_registration(member, name("Tablet"))).err(),
        Some(down.clone())
    );
    assert_eq!(block_on(passkeys.start_sign_in()).err(), Some(down.clone()));
    assert_eq!(
        block_on(passkeys.finish_registration(member, &ports.own_session(member), &browser, "")),
        Err(down.clone())
    );
    assert_eq!(block_on(passkeys.finish_sign_in(&browser, "")), Err(down.clone()));
    assert_eq!(block_on(passkeys.remove(member, passkey_id(7))), Err(down));
}
