use std::sync::Arc;
use std::time::Duration;

use domain::identity::{Client, MfaPolicy};

use super::super::passkey::Passkeys;
use super::super::passkey::tests::{register, with_member};
use super::super::tests::{InMemory, MINUTE, email, member_id, right, verifier, with_admin, wrong};
use super::super::totp::tests as codes;
use super::super::{FirstFactor, TokenSource};
use super::*;
use crate::tests::block_on;

const REQUIRED: Result<(), AppError> = Err(AppError::ReauthenticationRequired);

fn admin() -> MemberId {
    member_id(0)
}

fn recent(identity: &Identity, session: &Token) -> Result<(), AppError> {
    block_on(identity.require_recent_authentication(session))
}

/// A session of the administrator that started 15 minutes ago.
fn stale(ports: &InMemory) -> Token {
    let session = ports.own_session(admin());
    ports.advance(15 * MINUTE);
    session
}

fn last_action(ports: &InMemory) -> AuditAction {
    ports.events().last().unwrap().1
}

fn is_rate_limited(result: &Result<(), AppError>) -> bool {
    matches!(result, Err(AppError::RateLimited(_)))
}

#[test]
fn a_session_needs_a_new_verification_15_minutes_after_the_sign_in() {
    let (identity, ports) = with_admin();
    let session = ports.own_session(admin());
    ports.advance(14 * MINUTE + Duration::from_secs(59));
    assert_eq!(recent(&identity, &session), Ok(()));
    ports.advance(Duration::from_secs(1));
    assert_eq!(recent(&identity, &session), REQUIRED);
    ports.state.lock().unwrap().sessions.clear();
    assert_eq!(recent(&identity, &session), Err(AppError::Unauthenticated));
}

#[test]
fn a_right_password_verifies_the_session_for_15_minutes() {
    let (totp, identity, ports) = codes::totp();
    let session = stale(&ports);
    let verified = block_on(identity.reauthenticate(admin(), &session, &right(), None, &totp));
    assert_eq!(verified, Ok(()));
    assert_eq!(last_action(&ports), AuditAction::ReauthenticationSucceeded);
    assert_eq!(recent(&identity, &session), Ok(()));
    ports.advance(15 * MINUTE);
    assert_eq!(recent(&identity, &session), REQUIRED);
}

#[test]
fn wrong_passwords_count_together_with_the_sign_ins_of_the_email() {
    let (totp, identity, ports) = codes::totp();
    let session = stale(&ports);
    for _ in 0..5 {
        let refused = block_on(identity.reauthenticate(admin(), &session, &wrong(), None, &totp));
        assert_eq!(refused, Err(AppError::WrongPassword));
        assert_eq!(last_action(&ports), AuditAction::ReauthenticationFailed);
    }
    assert_eq!(recent(&identity, &session), REQUIRED);
    let sixth = block_on(identity.reauthenticate(admin(), &session, &right(), None, &totp));
    assert!(is_rate_limited(&sixth));
    let sign_in = block_on(identity.sign_in(&email(), &right()));
    assert!(is_rate_limited(&sign_in.map(|_| ())));
}

#[test]
fn a_member_who_enabled_totp_needs_the_password_and_a_code() {
    let (totp, identity, ports, _) = codes::enabled();
    let session = stale(&ports);
    let verify = |password: &Password, code: Option<&SecondFactorCode>| {
        block_on(identity.reauthenticate(admin(), &session, password, code, &totp))
    };
    let shown = codes::shown(&ports);
    assert_eq!(verify(&wrong(), Some(&shown)), Err(AppError::WrongPassword));
    assert_eq!(verify(&right(), None), Err(AppError::WrongCode));
    assert_eq!(verify(&right(), Some(&codes::wrong())), Err(AppError::WrongCode));
    assert_eq!(last_action(&ports), AuditAction::ReauthenticationFailed);
    assert_eq!(recent(&identity, &session), REQUIRED);

    assert_eq!(verify(&right(), Some(&shown)), Ok(()));
    assert_eq!(recent(&identity, &session), Ok(()));
    assert_eq!(verify(&right(), Some(&shown)), Err(AppError::WrongCode));
}

#[test]
fn wrong_codes_count_together_with_the_other_codes_of_the_member() {
    let (totp, identity, ports, _) = codes::enabled();
    let session = stale(&ports);
    for _ in 0..5 {
        let refused = block_on(identity.reauthenticate(admin(), &session, &right(), Some(&codes::wrong()), &totp));
        assert_eq!(refused, Err(AppError::WrongCode));
    }
    assert!(is_rate_limited(&block_on(
        totp.deactivate(admin(), &codes::shown(&ports))
    )));
    assert_eq!(
        block_on(identity.sign_in(&email(), &right())).unwrap().next,
        FirstFactor::NeedsCode
    );
}

#[test]
fn a_secret_that_does_not_open_is_no_wrong_code() {
    let (totp, identity, ports, _) = codes::enabled();
    let session = stale(&ports);
    ports.state.lock().unwrap().totps.get_mut(&admin()).unwrap().sealed = Vec::new();
    let failed = block_on(identity.reauthenticate(admin(), &session, &right(), Some(&codes::shown(&ports)), &totp));
    assert!(matches!(failed, Err(AppError::Unexpected(_))));
}

#[test]
fn a_member_who_must_have_mfa_does_not_verify_with_a_password_alone() {
    let (passkeys, identity, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    let methods = block_on(identity.verification_methods(admin())).unwrap();
    assert!(methods.password_hash.is_some() && methods.has_passkey && !methods.needs_code);

    ports.state.lock().unwrap().mfa = Some(MfaPolicy::Required);
    let (totp, ..) = codes::totp();
    let session = stale(&ports);
    let refused = block_on(identity.reauthenticate(admin(), &session, &right(), None, &totp));
    assert_eq!(refused, Err(AppError::WrongPassword));
    assert_eq!(recent(&identity, &session), REQUIRED);
}

#[test]
fn a_session_that_ended_is_not_verified() {
    let (totp, identity, ports) = codes::totp();
    let session = stale(&ports);
    ports.state.lock().unwrap().sessions.clear();
    let verified = block_on(identity.reauthenticate(admin(), &session, &right(), None, &totp));
    assert_eq!(verified, Err(AppError::Unauthenticated));
}

fn with_passkey() -> (Passkeys, Identity, Arc<InMemory>, Token) {
    let (passkeys, identity, ports) = with_member();
    register(&passkeys, &ports, 7).unwrap();
    let session = stale(&ports);
    (passkeys, identity, ports, session)
}

fn answer(passkeys: &Passkeys, session: &Token, answer: &str) -> Result<(), AppError> {
    let started = block_on(passkeys.start_reauthentication(admin())).unwrap();
    assert_eq!(started.options, "[[7]]");
    block_on(passkeys.finish_reauthentication(admin(), session, &started.browser, answer))
}

#[test]
fn a_passkey_of_the_member_verifies_the_session() {
    let (passkeys, identity, ports, session) = with_passkey();
    assert_eq!(answer(&passkeys, &session, "0 7 sign-in 1"), Ok(()));
    assert_eq!(last_action(&ports), AuditAction::ReauthenticationSucceeded);
    assert_eq!(recent(&identity, &session), Ok(()));
}

#[test]
fn an_answer_that_fails_a_check_does_not_verify_the_session() {
    let (passkeys, identity, ports, session) = with_passkey();
    for wrong in ["", "0 8 sign-in 1", "0 7 registration 1", "0 7 sign-in 0"] {
        assert_eq!(answer(&passkeys, &session, wrong), Err(AppError::PasskeyRefused));
        assert_eq!(last_action(&ports), AuditAction::ReauthenticationFailed);
    }
    ports.state.lock().unwrap().link_races = true;
    assert_eq!(
        answer(&passkeys, &session, "0 7 sign-in 1"),
        Err(AppError::PasskeyRefused)
    );
    assert_eq!(recent(&identity, &session), REQUIRED);
}

#[test]
fn a_passkey_of_another_member_does_not_verify_the_session() {
    let (passkeys, identity, ports, session) = with_passkey();
    let started = block_on(passkeys.start_reauthentication(admin())).unwrap();
    for (stored, _) in &mut ports.state.lock().unwrap().passkeys {
        stored.member = member_id(1);
    }
    let finished = passkeys.finish_reauthentication(admin(), &session, &started.browser, "1 7 sign-in 1");
    assert_eq!(block_on(finished), Err(AppError::PasskeyRefused));
    assert_eq!(recent(&identity, &session), REQUIRED);
    assert_eq!(
        block_on(passkeys.start_reauthentication(admin())).err(),
        Some(AppError::NotFound)
    );
}

#[test]
fn a_sign_in_and_a_reauthentication_do_not_answer_each_other() {
    let (passkeys, _, _, session) = with_passkey();
    let sign_in = block_on(passkeys.start_sign_in()).unwrap();
    let finished = passkeys.finish_reauthentication(admin(), &session, &sign_in.browser, "0 7 sign-in 1");
    assert_eq!(block_on(finished), Err(AppError::PasskeyRefused));
    let verification = block_on(passkeys.start_reauthentication(admin())).unwrap();
    let finished = passkeys.finish_sign_in(&verification.browser, "0 7 sign-in 1");
    assert_eq!(block_on(finished), Err(AppError::Unauthenticated));
}

fn authorize(identity: &Identity, web: &Token, ports: &InMemory) -> Token {
    let challenge = TokenSource::challenge(ports, &verifier("a"));
    block_on(identity.authorize_app(web, challenge)).unwrap()
}

#[test]
fn an_app_takes_over_the_authentication_time_of_the_web_session() {
    let (identity, ports) = with_admin();
    let web = stale(&ports);
    let code = authorize(&identity, &web, &ports);
    let app = block_on(identity.start_app_session(&code, &verifier("a"))).unwrap();
    assert!(block_on(identity.authenticate(&app, Client::App)).is_ok());
    assert_eq!(recent(&identity, &app), REQUIRED);

    let web = ports.own_session(admin());
    let code = authorize(&identity, &web, &ports);
    ports.advance(MINUTE);
    let verify = |verifier| block_on(identity.reauthenticate_app(admin(), &app, &code, &verifier));
    assert_eq!(verify(verifier("a")), Ok(()));
    assert_eq!(last_action(&ports), AuditAction::ReauthenticationSucceeded);
    assert_eq!(recent(&identity, &app), Ok(()));
    assert_eq!(verify(verifier("a")), Err(AppError::WrongCode));
    ports.advance(14 * MINUTE);
    assert_eq!(recent(&identity, &app), REQUIRED);
}

#[test]
fn an_app_authorization_of_another_member_or_verifier_verifies_no_app() {
    let (identity, ports) = with_admin();
    let app = stale(&ports);
    let code = authorize(&identity, &app, &ports);
    let wrong_verifier = block_on(identity.reauthenticate_app(admin(), &app, &code, &verifier("b")));
    assert_eq!(wrong_verifier, Err(AppError::WrongCode));
    let code = authorize(&identity, &app, &ports);
    let other_member = block_on(identity.reauthenticate_app(member_id(1), &app, &code, &verifier("a")));
    assert_eq!(other_member, Err(AppError::WrongCode));
}
