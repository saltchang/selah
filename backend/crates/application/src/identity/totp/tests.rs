use std::sync::atomic::Ordering;

use domain::identity::{Client, SecondFactorCode};

use super::super::tests::{
    InMemory, MINUTE, Session, State, StoredTotp, email, index_of, member_id, right, with_admin,
};
use super::super::{FirstFactor, Identity};
use super::*;
use crate::tests::block_on;

const TIME_STEP: Duration = Duration::from_secs(30);

fn use_proof(state: &mut State, member: MemberId, proof: Proof) -> bool {
    let Some(totp) = state.totps.get_mut(&member).filter(|totp| totp.enabled) else {
        return false;
    };
    match proof {
        Proof::TimeStep(step) => {
            let is_later = step > totp.last_time_step;
            totp.last_time_step = totp.last_time_step.max(step);
            is_later
        }
        Proof::RecoveryCode(used) => {
            let before = totp.recovery_codes.len();
            totp.recovery_codes.retain(|code| *code != used);
            totp.recovery_codes.len() < before
        }
    }
}

impl TotpStore for InMemory {
    fn status(&self, member: MemberId) -> PortFuture<'_, TotpStatus> {
        self.respond(move |state| {
            let enabled = state.totps.get(&member).filter(|totp| totp.enabled);
            TotpStatus {
                enabled: enabled.is_some(),
                recovery_codes_left: enabled.map_or(0, |totp| u32::try_from(totp.recovery_codes.len()).unwrap()),
            }
        })
    }

    fn enrol(&self, member: MemberId, session: TokenHash, sealed: Vec<u8>) -> PortFuture<'_, Option<Email>> {
        self.respond_as(session, move |state| {
            if state.totps.get(&member).is_some_and(|totp| totp.enabled) {
                return None;
            }
            let stored = StoredTotp {
                sealed,
                enabled: false,
                last_time_step: 0,
                recovery_codes: Vec::new(),
            };
            state.totps.insert(member, stored);
            Some(state.members[index_of(member)].0.clone())
        })
    }

    fn sealed_secret(&self, member: MemberId, enabled: bool) -> PortFuture<'_, Option<Vec<u8>>> {
        self.respond(move |state| {
            let totp = state.totps.get(&member).filter(|totp| totp.enabled == enabled)?;
            Some(totp.sealed.clone())
        })
    }

    fn enable(
        &self,
        member: MemberId,
        session: TokenHash,
        sealed: Vec<u8>,
        time_step: i64,
        recovery_codes: Vec<TokenHash>,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.respond_as(session, move |state| {
            let races = state.link_races;
            let to_enable = |totp: &&mut StoredTotp| !totp.enabled && totp.sealed == sealed && !races;
            let Some(totp) = state.totps.get_mut(&member).filter(to_enable) else {
                return false;
            };
            totp.enabled = true;
            totp.last_time_step = time_step;
            totp.recovery_codes = recovery_codes;
            state.events.push((event.member, event.action));
            true
        })
    }

    fn disable(&self, member: MemberId, proof: Proof, event: AuditEvent) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            if !use_proof(state, member, proof) {
                return false;
            }
            state.totps.remove(&member);
            state.pending.retain(|_, (owner, _)| *owner != member);
            state.events.push((event.member, event.action));
            true
        })
    }

    fn replace_recovery_codes(
        &self,
        member: MemberId,
        proof: Proof,
        recovery_codes: Vec<TokenHash>,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            if !use_proof(state, member, proof) {
                return false;
            }
            state.totps.get_mut(&member).unwrap().recovery_codes = recovery_codes;
            state.events.push((event.member, event.action));
            true
        })
    }

    fn pending_member(&self, pending: TokenHash, created_after: SystemTime) -> PortFuture<'_, Option<MemberId>> {
        self.respond(move |state| {
            let (member, created_at) = state.pending.get(&pending)?;
            (*created_at > created_after).then_some(*member)
        })
    }

    fn finish_sign_in(
        &self,
        pending: TokenHash,
        proof: Proof,
        session: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, Option<u32>> {
        self.respond(move |state| {
            let (member, _) = *state.pending.get(&pending)?;
            if !use_proof(state, member, proof) {
                return None;
            }
            state.pending.remove(&pending);
            state.sessions.insert(session, Session::new(member, Client::Web, event));
            state.events.push((event.member, event.action));
            u32::try_from(state.totps[&member].recovery_codes.len()).ok()
        })
    }

    fn reauthenticate_with_code(
        &self,
        member: MemberId,
        session: TokenHash,
        proof: Proof,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.respond_as(session, move |state| {
            let accepted = use_proof(state, member, proof);
            if accepted {
                state.reauthenticate(session, event);
            }
            accepted
        })
    }
}

/// The code of a time step is the step itself, so a test can tell which code is right.
impl TotpSecrets for InMemory {
    fn generate(&self, member: MemberId) -> Result<NewSecret, AppError> {
        Ok(NewSecret {
            secret: "SECRET".to_owned(),
            sealed: member.as_uuid().as_bytes().to_vec(),
        })
    }

    fn uri(&self, secret: &str, email: &Email) -> Result<String, AppError> {
        Ok(format!("otpauth://totp/{}?secret={secret}", email.as_str()))
    }

    fn time_step(
        &self,
        member: MemberId,
        sealed: &[u8],
        code: &TotpCode,
        now: SystemTime,
    ) -> Result<Option<i64>, AppError> {
        if sealed != member.as_uuid().as_bytes() {
            return Err(AppError::Unexpected("the secret does not open".to_owned()));
        }
        let step = time_step_of(now);
        Ok((step - 1..=step + 1).find(|step| digits(*step) == code.expose()))
    }

    fn recovery_code(&self) -> Result<RecoveryCode, AppError> {
        let number = self.tokens.fetch_add(1, Ordering::Relaxed);
        Ok(RecoveryCode::from_random(u128::from(number).to_be_bytes()))
    }

    fn hash_recovery_code(&self, code: &RecoveryCode) -> TokenHash {
        let mut hash = [0; 32];
        hash[..16].copy_from_slice(code.expose().as_bytes());
        TokenHash(hash)
    }
}

fn time_step_of(now: SystemTime) -> i64 {
    let since_epoch = now.duration_since(SystemTime::UNIX_EPOCH).unwrap().as_secs();
    i64::try_from(since_epoch / TIME_STEP.as_secs()).unwrap()
}

fn digits(step: i64) -> String {
    format!("{:06}", step % 1_000_000)
}

fn parse(raw: &str) -> SecondFactorCode {
    SecondFactorCode::parse(raw).unwrap()
}

/// The TOTP code that an authenticator App shows now.
pub(in crate::identity) fn shown(ports: &InMemory) -> SecondFactorCode {
    parse(&digits(time_step_of(ports.now())))
}

pub(in crate::identity) fn wrong() -> SecondFactorCode {
    parse("500000")
}

fn recovery(code: &RecoveryCode) -> SecondFactorCode {
    parse(&code.grouped())
}

fn admin() -> MemberId {
    member_id(0)
}

fn own(ports: &InMemory) -> Token {
    ports.own_session(admin())
}

pub(in crate::identity) fn totp() -> (Totp, Identity, Arc<InMemory>) {
    let (identity, ports) = with_admin();
    let totp = Totp::new(
        ports.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
    );
    (totp, identity, ports)
}

/// An administrator who enabled TOTP one time step ago, with the recovery codes.
pub(in crate::identity) fn enabled() -> (Totp, Identity, Arc<InMemory>, Vec<RecoveryCode>) {
    let (totp, identity, ports) = totp();
    block_on(totp.enrol(admin(), &own(&ports))).unwrap();
    let codes = block_on(totp.activate(admin(), &own(&ports), &shown(&ports))).unwrap();
    ports.advance(TIME_STEP);
    ports.state.lock().unwrap().events.clear();
    (totp, identity, ports, codes)
}

fn pending(identity: &Identity) -> Token {
    let sign_in = block_on(identity.sign_in(&email(), &right())).unwrap();
    assert_eq!(sign_in.next, FirstFactor::NeedsCode);
    sign_in.token
}

fn left(count: u32) -> TotpStatus {
    TotpStatus {
        enabled: true,
        recovery_codes_left: count,
    }
}

const DISABLED: TotpStatus = TotpStatus {
    enabled: false,
    recovery_codes_left: 0,
};

#[test]
fn a_code_of_the_new_secret_enables_totp_with_10_recovery_codes() {
    let (totp, _, ports) = totp();
    let enrolment = block_on(totp.enrol(admin(), &own(&ports))).unwrap();
    assert_eq!(enrolment.secret, "SECRET");
    assert_eq!(enrolment.uri, "otpauth://totp/admin@example.org?secret=SECRET");
    assert_eq!(block_on(totp.status(admin())), Ok(DISABLED));

    let codes = block_on(totp.activate(admin(), &own(&ports), &shown(&ports))).unwrap();
    assert_eq!(codes.len(), 10);
    assert_eq!(block_on(totp.status(admin())), Ok(left(10)));
    assert_eq!(ports.events().last(), Some(&(Some(admin()), AuditAction::TotpEnabled)));
}

#[test]
fn a_wrong_code_does_not_enable_totp() {
    let (totp, _, ports) = totp();
    block_on(totp.enrol(admin(), &own(&ports))).unwrap();
    for code in [wrong(), parse("ab0c-d3ef-gh4j-km5n")] {
        assert_eq!(
            block_on(totp.activate(admin(), &own(&ports), &code)),
            Err(AppError::WrongCode)
        );
    }
    assert_eq!(block_on(totp.status(admin())), Ok(DISABLED));
}

#[test]
fn totp_needs_a_new_secret_before_it_is_enabled() {
    let (totp, _, ports) = totp();
    let code = shown(&ports);
    assert_eq!(
        block_on(totp.activate(admin(), &own(&ports), &code)),
        Err(AppError::NotFound)
    );
    block_on(totp.enrol(admin(), &own(&ports))).unwrap();
    ports.state.lock().unwrap().link_races = true;
    assert_eq!(
        block_on(totp.activate(admin(), &own(&ports), &code)),
        Err(AppError::NotFound)
    );
}

/// Issue #126: an administrator resets the member's MFA while the request runs.
#[test]
fn a_session_that_ended_sets_up_no_totp() {
    let (totp, _, ports) = totp();
    let session = own(&ports);
    ports.state.lock().unwrap().sessions.clear();
    assert_eq!(
        block_on(totp.enrol(admin(), &session)).err(),
        Some(AppError::Unauthenticated)
    );

    block_on(totp.enrol(admin(), &own(&ports))).unwrap();
    ports.state.lock().unwrap().sessions.clear();
    assert_eq!(
        block_on(totp.activate(admin(), &session, &shown(&ports))),
        Err(AppError::Unauthenticated)
    );
    assert_eq!(block_on(totp.status(admin())), Ok(DISABLED));
}

#[test]
fn an_enabled_secret_is_not_replaced() {
    let (totp, _, ports, _) = enabled();
    assert_eq!(
        block_on(totp.enrol(admin(), &own(&ports))).err(),
        Some(AppError::NotFound)
    );
    assert_eq!(
        block_on(totp.activate(admin(), &own(&ports), &shown(&ports))),
        Err(AppError::NotFound)
    );
}

#[test]
fn a_totp_code_turns_a_pending_sign_in_into_a_session() {
    let (totp, identity, ports, _) = enabled();
    let pending = pending(&identity);
    assert_eq!(
        block_on(identity.authenticate(&pending, Client::Web)),
        Err(AppError::Unauthenticated)
    );
    assert_eq!(ports.events(), []);

    let finished = block_on(totp.finish_sign_in(&pending, &shown(&ports))).unwrap();
    assert_eq!(finished.recovery_codes_left, 10);
    let actor = block_on(identity.authenticate(&finished.session, Client::Web)).unwrap();
    assert_eq!(actor.member, admin());
    assert_eq!(ports.events(), [(Some(admin()), AuditAction::SignInSucceeded)]);
    ports.advance(TIME_STEP);
    assert_eq!(
        block_on(totp.finish_sign_in(&pending, &shown(&ports))),
        Err(AppError::Unauthenticated)
    );
}

#[test]
fn a_recovery_code_signs_in_once() {
    let (totp, identity, ports, codes) = enabled();
    let code = recovery(&codes[3]);
    let finished = block_on(totp.finish_sign_in(&pending(&identity), &code)).unwrap();
    assert_eq!(finished.recovery_codes_left, 9);
    assert_eq!(
        block_on(totp.finish_sign_in(&pending(&identity), &code)),
        Err(AppError::WrongCode)
    );
    assert_eq!(
        ports.events(),
        [
            (Some(admin()), AuditAction::SignInWithRecoveryCode),
            (Some(admin()), AuditAction::SignInFailed),
        ]
    );
}

#[test]
fn a_totp_code_works_once_and_no_earlier_code_works_after_it() {
    let (totp, identity, ports, _) = enabled();
    let earlier = shown(&ports);
    ports.advance(TIME_STEP);
    let code = shown(&ports);
    block_on(totp.finish_sign_in(&pending(&identity), &code)).unwrap();
    let pending = pending(&identity);
    for used in [code, earlier] {
        assert_eq!(block_on(totp.finish_sign_in(&pending, &used)), Err(AppError::WrongCode));
    }
    ports.advance(TIME_STEP);
    assert!(block_on(totp.finish_sign_in(&pending, &shown(&ports))).is_ok());
}

#[test]
fn a_pending_sign_in_ends_after_10_minutes() {
    let (totp, identity, ports, _) = enabled();
    let (late, in_time) = (pending(&identity), pending(&identity));
    ports.advance(Duration::from_secs(599));
    assert!(block_on(totp.finish_sign_in(&in_time, &shown(&ports))).is_ok());
    ports.advance(Duration::from_secs(1));
    assert_eq!(
        block_on(totp.finish_sign_in(&late, &shown(&ports))),
        Err(AppError::Unauthenticated)
    );
}

#[test]
fn the_sign_in_and_the_settings_count_wrong_codes_together() {
    let (totp, identity, ports, codes) = enabled();
    let pending = pending(&identity);
    assert_eq!(block_on(totp.deactivate(admin(), &wrong())), Err(AppError::WrongCode));
    assert_eq!(
        block_on(totp.regenerate_recovery_codes(admin(), &wrong())),
        Err(AppError::WrongCode)
    );
    ports.advance(MINUTE);
    for _ in 0..3 {
        assert_eq!(
            block_on(totp.finish_sign_in(&pending, &wrong())),
            Err(AppError::WrongCode)
        );
    }
    let wait = AppError::RateLimited(14 * MINUTE);
    let right = shown(&ports);
    assert_eq!(block_on(totp.finish_sign_in(&pending, &right)), Err(wait.clone()));
    assert_eq!(block_on(totp.deactivate(admin(), &right)), Err(wait.clone()));
    assert_eq!(
        block_on(totp.regenerate_recovery_codes(admin(), &recovery(&codes[0]))),
        Err(wait)
    );
    ports.advance(14 * MINUTE);
    assert_eq!(block_on(totp.deactivate(admin(), &shown(&ports))), Ok(()));
}

#[test]
fn right_codes_do_not_count_toward_the_limit() {
    let (totp, identity, ports, _) = enabled();
    for _ in 0..3 {
        block_on(totp.finish_sign_in(&pending(&identity), &shown(&ports))).unwrap();
        ports.advance(TIME_STEP);
        block_on(totp.regenerate_recovery_codes(admin(), &shown(&ports))).unwrap();
        ports.advance(TIME_STEP);
    }
    block_on(totp.deactivate(admin(), &shown(&ports))).unwrap();
    for _ in 0..5 {
        block_on(totp.enrol(admin(), &own(&ports))).unwrap();
        block_on(totp.activate(admin(), &own(&ports), &shown(&ports))).unwrap();
        ports.advance(TIME_STEP);
        block_on(totp.deactivate(admin(), &shown(&ports))).unwrap();
    }
}

#[test]
fn requests_without_a_secret_do_not_count_toward_the_limit() {
    let (totp, _, ports) = totp();
    let code = shown(&ports);
    for _ in 0..5 {
        assert_eq!(
            block_on(totp.activate(admin(), &own(&ports), &code)),
            Err(AppError::NotFound)
        );
        assert_eq!(block_on(totp.deactivate(admin(), &code)), Err(AppError::NotFound));
    }
    block_on(totp.enrol(admin(), &own(&ports))).unwrap();
    assert!(block_on(totp.activate(admin(), &own(&ports), &shown(&ports))).is_ok());
}

#[test]
fn a_code_disables_totp_and_ends_the_pending_sign_ins() {
    let (totp, identity, ports, _) = enabled();
    let pending = pending(&identity);
    block_on(totp.deactivate(admin(), &shown(&ports))).unwrap();
    assert_eq!(block_on(totp.status(admin())), Ok(DISABLED));
    assert_eq!(ports.events(), [(Some(admin()), AuditAction::TotpDisabled)]);
    assert_eq!(
        block_on(totp.finish_sign_in(&pending, &shown(&ports))),
        Err(AppError::Unauthenticated)
    );
    let sign_in = block_on(identity.sign_in(&email(), &right())).unwrap();
    assert_eq!(sign_in.next, FirstFactor::SignedIn);
    assert_eq!(
        block_on(totp.deactivate(admin(), &shown(&ports))),
        Err(AppError::NotFound)
    );
}

#[test]
fn new_recovery_codes_replace_the_earlier_ones() {
    let (totp, identity, ports, earlier) = enabled();
    let codes = block_on(totp.regenerate_recovery_codes(admin(), &recovery(&earlier[0]))).unwrap();
    assert_eq!(codes.len(), 10);
    assert_eq!(ports.events(), [(Some(admin()), AuditAction::RecoveryCodesRegenerated)]);
    let pending = pending(&identity);
    assert_eq!(
        block_on(totp.finish_sign_in(&pending, &recovery(&earlier[1]))),
        Err(AppError::WrongCode)
    );
    let finished = block_on(totp.finish_sign_in(&pending, &recovery(&codes[1]))).unwrap();
    assert_eq!(finished.recovery_codes_left, 9);
}

#[test]
fn recovery_codes_work_after_the_operator_lost_the_key() {
    let (totp, identity, ports, codes) = enabled();
    ports.state.lock().unwrap().totps.get_mut(&admin()).unwrap().sealed = Vec::new();
    let pending = pending(&identity);
    for _ in 0..FAILURE_LIMIT {
        assert!(matches!(
            block_on(totp.finish_sign_in(&pending, &shown(&ports))),
            Err(AppError::Unexpected(_))
        ));
    }
    assert!(block_on(totp.finish_sign_in(&pending, &recovery(&codes[0]))).is_ok());
    assert_eq!(block_on(totp.deactivate(admin(), &recovery(&codes[1]))), Ok(()));
}
