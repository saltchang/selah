use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use domain::identity::{DisplayName, MfaPolicy, Passkey};
use domain::shared::Role;
use uuid::Uuid;

use super::passkey::{PasskeyAttempt, StoredPasskey};
use super::*;
use crate::tests::block_on;

pub(super) const MINUTE: Duration = Duration::from_mins(1);
const DAY: Duration = Duration::from_hours(24);

pub(super) struct Session {
    pub(super) member: MemberId,
    pub(super) client: Client,
    created_at: SystemTime,
    used_at: SystemTime,
    pub(super) authenticated_at: SystemTime,
    pub(super) revoked: bool,
}

impl Session {
    pub(super) const fn new(member: MemberId, client: Client, event: AuditEvent) -> Self {
        Self {
            member,
            client,
            created_at: event.occurred_at,
            used_at: event.occurred_at,
            authenticated_at: event.occurred_at,
            revoked: false,
        }
    }
}

pub(super) struct StoredTotp {
    pub(super) sealed: Vec<u8>,
    pub(super) enabled: bool,
    pub(super) last_time_step: i64,
    pub(super) recovery_codes: Vec<TokenHash>,
}

struct AppAuthorization {
    member: MemberId,
    challenge: CodeChallenge,
    expires_at: SystemTime,
    authenticated_at: SystemTime,
}

#[derive(Default)]
pub(crate) struct State {
    pub(super) members: Vec<(Email, Option<String>)>,
    links: HashMap<TokenHash, (MemberId, SystemTime, bool)>,
    pub(super) sessions: HashMap<TokenHash, Session>,
    pub(super) attempts: HashMap<TokenHash, SignInAttempt>,
    pub(super) identities: HashMap<(Provider, String), MemberId>,
    app_authorizations: HashMap<TokenHash, AppAuthorization>,
    pub(super) totps: HashMap<MemberId, StoredTotp>,
    pub(super) passkeys: Vec<(StoredPasskey, Passkey)>,
    pub(super) passkey_attempts: HashMap<TokenHash, PasskeyAttempt>,
    pub(super) pending: HashMap<TokenHash, (MemberId, SystemTime)>,
    pub(super) events: Vec<(Option<MemberId>, AuditAction)>,
    pub(super) invitations: Vec<super::membership::tests::Stored>,
    pub(super) accepted: Vec<(MemberId, Option<DisplayName>, Role)>,
    pub(super) acceptance_races: bool,
    pub(super) link_races: bool,
    /// `Required` applies to every member, whatever the role.
    pub(super) mfa: Option<MfaPolicy>,
    pub(super) down: bool,
}

impl State {
    fn use_app_authorization(
        &mut self,
        code: TokenHash,
        challenge: CodeChallenge,
        now: SystemTime,
    ) -> Option<AppAuthorization> {
        let code = self.app_authorizations.remove(&code)?;
        (code.challenge == challenge && code.expires_at > now).then_some(code)
    }

    /// Records that the member verified their identity in the session.
    pub(super) fn reauthenticate(&mut self, session: TokenHash, event: AuditEvent) {
        self.sessions.get_mut(&session).unwrap().authenticated_at = event.occurred_at;
        self.events.push((event.member, event.action));
    }

    pub(super) fn requires_mfa(&self) -> bool {
        self.mfa == Some(MfaPolicy::Required)
    }

    pub(super) fn needs_mfa(&self, member: MemberId) -> bool {
        let has_totp = self.totps.get(&member).is_some_and(|totp| totp.enabled);
        let has_passkey = self.passkeys.iter().any(|(passkey, _)| passkey.member == member);
        self.requires_mfa() && !has_totp && !has_passkey
    }
}

#[derive(Default)]
pub(crate) struct InMemory {
    pub(super) state: Mutex<State>,
    now: Mutex<Duration>,
    pub(super) tokens: AtomicU64,
    verifications: AtomicU64,
}

pub(super) fn member_id(index: usize) -> MemberId {
    MemberId::new(Uuid::from_u128(index as u128 + 1))
}

pub(super) fn index_of(member: MemberId) -> usize {
    usize::try_from(member.as_uuid().as_u128()).unwrap() - 1
}

impl InMemory {
    pub(super) fn respond<T: Send + 'static>(&self, change: impl FnOnce(&mut State) -> T) -> PortFuture<'_, T> {
        let mut state = self.state.lock().unwrap();
        let result = if state.down {
            Err(AppError::Unavailable("database".to_owned()))
        } else {
            Ok(change(&mut state))
        };
        Box::pin(async move { result })
    }

    /// As `respond`, but fails when the session has ended.
    pub(super) fn respond_as<T: Send + 'static>(
        &self,
        session: TokenHash,
        change: impl FnOnce(&mut State) -> T,
    ) -> PortFuture<'_, T> {
        let result = self.respond(move |state| {
            let is_signed_in = state.sessions.get(&session).is_some_and(|session| !session.revoked);
            is_signed_in.then(|| change(state))
        });
        Box::pin(async move { result.await?.ok_or(AppError::Unauthenticated) })
    }

    /// The token of a web session of the member, which starts without an event.
    pub(super) fn own_session(&self, member: MemberId) -> Token {
        let token = Token::parse(format!("{:064x}", u64::from(u32::MAX) - 1)).unwrap();
        let started = event(Some(member), AuditAction::SignInSucceeded, self.now());
        let session = Session::new(member, Client::Web, started);
        self.state
            .lock()
            .unwrap()
            .sessions
            .insert(TokenSource::hash(self, &token), session);
        token
    }

    pub(super) fn advance(&self, time: Duration) {
        *self.now.lock().unwrap() += time;
    }

    pub(super) fn events(&self) -> Vec<(Option<MemberId>, AuditAction)> {
        self.state.lock().unwrap().events.clone()
    }
}

impl IdentityStore for InMemory {
    fn administrator<'a>(&'a self, email: &'a Email) -> PortFuture<'a, MemberId> {
        self.respond(|state| {
            let found = state.members.iter().position(|(known, _)| known == email);
            let index = found.unwrap_or_else(|| {
                state.members.push((email.clone(), None));
                state.members.len() - 1
            });
            member_id(index)
        })
    }

    fn replace_credentials(
        &self,
        member: MemberId,
        link: TokenHash,
        expires_at: SystemTime,
        event: AuditEvent,
    ) -> PortFuture<'_, ()> {
        self.respond(move |state| {
            state.members[index_of(member)].1 = None;
            state.sessions.retain(|_, session| session.member != member);
            state.app_authorizations.retain(|_, code| code.member != member);
            state.links.retain(|_, (owner, _, _)| *owner != member);
            state.identities.retain(|_, owner| *owner != member);
            state.passkeys.retain(|(passkey, _)| passkey.member != member);
            state.links.insert(link, (member, expires_at, false));
            state.events.push((event.member, event.action));
        })
    }

    fn setup_link_member(&self, link: TokenHash, now: SystemTime) -> PortFuture<'_, Option<MemberId>> {
        self.respond(move |state| {
            state
                .links
                .get(&link)
                .filter(|(_, expires_at, used)| !used && *expires_at > now)
                .map(|(member, _, _)| *member)
        })
    }

    fn set_password<'a>(&'a self, link: TokenHash, password_hash: &'a str, event: AuditEvent) -> PortFuture<'a, bool> {
        self.respond(move |state| {
            let usable = state
                .links
                .get_mut(&link)
                .filter(|(_, expires_at, used)| !used && *expires_at > event.occurred_at);
            let Some((member, _, used)) = usable.filter(|_| !state.link_races) else {
                return false;
            };
            *used = true;
            state.members[index_of(*member)].1 = Some(password_hash.to_owned());
            state.events.push((event.member, event.action));
            true
        })
    }

    fn credential<'a>(&'a self, email: &'a Email) -> PortFuture<'a, Option<Credential>> {
        self.respond(|state| {
            let index = state.members.iter().position(|(known, _)| known == email)?;
            Some(Credential {
                member: member_id(index),
                password_hash: state.members[index].1.clone(),
            })
        })
    }

    fn sign_in(&self, member: MemberId, token: TokenHash, event: AuditEvent) -> PortFuture<'_, FirstFactor> {
        self.respond(move |state| {
            if state.totps.get(&member).is_some_and(|totp| totp.enabled) {
                state.pending.insert(token, (member, event.occurred_at));
                return FirstFactor::NeedsCode;
            }
            state.sessions.insert(token, Session::new(member, Client::Web, event));
            state.events.push((event.member, event.action));
            FirstFactor::SignedIn
        })
    }

    fn touch_session(
        &self,
        session: TokenHash,
        client: Client,
        now: SystemTime,
        created_after: SystemTime,
        used_after: SystemTime,
    ) -> PortFuture<'_, Option<super::Session>> {
        self.respond(move |state| {
            let session = state.sessions.get_mut(&session).filter(|session| {
                !session.revoked
                    && session.client == client
                    && session.created_at > created_after
                    && session.used_at > used_after
            })?;
            session.used_at = now;
            let member = session.member;
            Some(super::Session {
                actor: Actor {
                    member,
                    role: Role::Administrator,
                },
                needs_mfa: state.needs_mfa(member),
            })
        })
    }

    fn session_revoked(&self, session: TokenHash) -> PortFuture<'_, bool> {
        self.respond(move |state| state.sessions.get(&session).is_some_and(|session| session.revoked))
    }

    fn end_session(&self, session: TokenHash, event: AuditEvent) -> PortFuture<'_, ()> {
        self.respond(move |state| {
            state.sessions.remove(&session);
            state.events.push((event.member, event.action));
        })
    }

    fn verification_methods(&self, member: MemberId) -> PortFuture<'_, VerificationMethods> {
        self.respond(move |state| {
            let (email, password_hash) = state.members[index_of(member)].clone();
            let needs_code = state.totps.get(&member).is_some_and(|totp| totp.enabled);
            let has_passkey = state.passkeys.iter().any(|(passkey, _)| passkey.member == member);
            let only_passkey = state.requires_mfa() && has_passkey && !needs_code;
            VerificationMethods {
                email,
                password_hash: password_hash.filter(|_| !only_passkey),
                needs_code,
                has_passkey,
            }
        })
    }

    fn authenticated_at(&self, session: TokenHash) -> PortFuture<'_, Option<SystemTime>> {
        self.respond(move |state| state.sessions.get(&session).map(|session| session.authenticated_at))
    }

    fn reauthenticate(&self, _: MemberId, session: TokenHash, event: AuditEvent) -> PortFuture<'_, ()> {
        self.respond_as(session, move |state| state.reauthenticate(session, event))
    }

    fn reauthenticate_app(
        &self,
        code: TokenHash,
        challenge: CodeChallenge,
        member: MemberId,
        session: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.respond_as(session, move |state| {
            let code = state.use_app_authorization(code, challenge, event.occurred_at);
            let Some(code) = code.filter(|code| code.member == member) else {
                return false;
            };
            let app = state.sessions.get_mut(&session).unwrap();
            app.authenticated_at = app.authenticated_at.max(code.authenticated_at);
            state.events.push((event.member, event.action));
            true
        })
    }

    fn authorize_app(
        &self,
        code: TokenHash,
        member: MemberId,
        session: TokenHash,
        challenge: CodeChallenge,
        expires_at: SystemTime,
    ) -> PortFuture<'_, ()> {
        self.respond_as(session, move |state| {
            let authorization = AppAuthorization {
                member,
                challenge,
                expires_at,
                authenticated_at: state.sessions[&session].authenticated_at,
            };
            state.app_authorizations.insert(code, authorization);
        })
    }

    fn use_app_authorization(
        &self,
        code: TokenHash,
        challenge: CodeChallenge,
        session: TokenHash,
        now: SystemTime,
    ) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            let Some(code) = state.use_app_authorization(code, challenge, now) else {
                return false;
            };
            let member = code.member;
            let signed_in = event(Some(member), AuditAction::SignInSucceeded, now);
            let app = Session {
                authenticated_at: code.authenticated_at,
                ..Session::new(member, Client::App, signed_in)
            };
            state.sessions.insert(session, app);
            state.events.push((signed_in.member, signed_in.action));
            true
        })
    }

    fn start_provider_attempt(
        &self,
        browser: TokenHash,
        attempt: SignInAttempt,
        now: SystemTime,
    ) -> PortFuture<'_, ()> {
        self.respond(move |state| {
            state.attempts.retain(|_, attempt| attempt.expires_at > now);
            state.attempts.insert(browser, attempt);
        })
    }

    fn take_provider_attempt(&self, browser: TokenHash, now: SystemTime) -> PortFuture<'_, Option<SignInAttempt>> {
        self.respond(move |state| {
            state
                .attempts
                .remove(&browser)
                .filter(|attempt| attempt.expires_at > now)
        })
    }

    fn linked_member<'a>(&'a self, provider: Provider, subject: &'a str) -> PortFuture<'a, Option<MemberId>> {
        self.respond(move |state| state.identities.get(&(provider, subject.to_owned())).copied())
    }

    fn link<'a>(
        &'a self,
        member: MemberId,
        provider: Provider,
        subject: &'a str,
        event: AuditEvent,
    ) -> PortFuture<'a, ()> {
        self.respond(move |state| {
            state.identities.entry((provider, subject.to_owned())).or_insert(member);
            state.events.push((event.member, event.action));
        })
    }
}

impl AuditLog for InMemory {
    fn record(&self, event: AuditEvent) -> PortFuture<'_, ()> {
        self.respond(move |state| state.events.push((event.member, event.action)))
    }
}

impl TokenSource for InMemory {
    fn generate(&self) -> Token {
        let number = self.tokens.fetch_add(1, Ordering::Relaxed);
        Token::parse(format!("{number:064x}")).unwrap()
    }

    fn hash(&self, token: &Token) -> TokenHash {
        let mut hash = [0; 32];
        hash[..8].copy_from_slice(&token.expose().as_bytes()[56..]);
        TokenHash(hash)
    }

    fn challenge(&self, verifier: &CodeVerifier) -> CodeChallenge {
        challenge_of(verifier)
    }
}

fn challenge_of(verifier: &CodeVerifier) -> CodeChallenge {
    let mut challenge = [0; 32];
    challenge.copy_from_slice(&verifier.expose().as_bytes()[..32]);
    CodeChallenge(challenge)
}

pub(super) fn verifier(letter: &str) -> CodeVerifier {
    CodeVerifier::parse(letter.repeat(43)).unwrap()
}

impl PasswordHasher for InMemory {
    fn hash<'a>(&'a self, password: &'a Password) -> PortFuture<'a, String> {
        self.respond(|_| format!("hash of {}", password.expose()))
    }

    fn verify<'a>(&'a self, password: &'a Password, hash: Option<&'a str>) -> PortFuture<'a, bool> {
        self.verifications.fetch_add(1, Ordering::Relaxed);
        self.respond(|_| hash == Some(format!("hash of {}", password.expose()).as_str()))
    }
}

impl Clock for InMemory {
    fn now(&self) -> SystemTime {
        SystemTime::UNIX_EPOCH + Duration::from_hours(500_000) + *self.now.lock().unwrap()
    }
}

fn identity() -> (Identity, Arc<InMemory>) {
    let ports = Arc::new(InMemory::default());
    let identity = Identity::new(
        ports.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
        ports.clone(),
    );
    (identity, ports)
}

pub(crate) fn email() -> Email {
    Email::parse("admin@example.org").unwrap()
}

fn password(raw: &str) -> Password {
    Password::parse(raw.to_owned()).unwrap()
}

pub(super) fn right() -> Password {
    password("correct horse battery")
}

pub(super) fn wrong() -> Password {
    password("incorrect horse battery")
}

fn unknown_token() -> Token {
    Token::parse("f".repeat(64)).unwrap()
}

/// An administrator who has set the password `right()`.
pub(super) fn with_admin() -> (Identity, Arc<InMemory>) {
    let (identity, ports) = identity();
    let link = block_on(identity.create_admin(&email())).unwrap();
    block_on(identity.set_password(&link, &right())).unwrap();
    (identity, ports)
}

#[test]
fn an_administrator_sets_a_password_with_the_setup_link_then_signs_in() {
    let (identity, ports) = with_admin();
    let session = block_on(identity.sign_in(&email(), &right())).unwrap().token;
    assert_eq!(
        block_on(identity.authenticate(&session, Client::Web)),
        Ok(Actor {
            member: member_id(0),
            role: Role::Administrator
        })
    );
    assert_eq!(
        ports.events(),
        [
            (Some(member_id(0)), AuditAction::SetupLinkCreated),
            (Some(member_id(0)), AuditAction::PasswordSet),
            (Some(member_id(0)), AuditAction::SignInSucceeded),
        ]
    );
}

#[test]
fn a_setup_link_sets_a_password_only_once() {
    let (identity, _) = identity();
    let link = block_on(identity.create_admin(&email())).unwrap();
    block_on(identity.set_password(&link, &right())).unwrap();
    assert_eq!(
        block_on(identity.set_password(&link, &wrong())),
        Err(AppError::NotFound)
    );
    assert!(block_on(identity.sign_in(&email(), &right())).is_ok());
}

#[test]
fn a_setup_link_expires_after_30_minutes() {
    let (identity, ports) = identity();
    let link = block_on(identity.create_admin(&email())).unwrap();
    ports.advance(30 * MINUTE);
    assert_eq!(
        block_on(identity.set_password(&link, &right())),
        Err(AppError::NotFound)
    );
}

#[test]
fn a_setup_link_works_just_before_30_minutes() {
    let (identity, ports) = identity();
    let link = block_on(identity.create_admin(&email())).unwrap();
    ports.advance(29 * MINUTE + Duration::from_secs(59));
    assert_eq!(block_on(identity.set_password(&link, &right())), Ok(()));
}

#[test]
fn an_unknown_setup_link_sets_no_password() {
    let (identity, _) = identity();
    assert_eq!(
        block_on(identity.set_password(&unknown_token(), &right())),
        Err(AppError::NotFound)
    );
}

#[test]
fn a_setup_link_that_another_request_uses_first_sets_no_password() {
    let (identity, ports) = identity();
    let link = block_on(identity.create_admin(&email())).unwrap();
    ports.state.lock().unwrap().link_races = true;
    assert_eq!(
        block_on(identity.set_password(&link, &right())),
        Err(AppError::NotFound)
    );
}

#[test]
fn a_new_setup_link_removes_the_password_the_sessions_and_the_earlier_link() {
    let (identity, _) = identity();
    let earlier = block_on(identity.create_admin(&email())).unwrap();
    let link = block_on(identity.create_admin(&email())).unwrap();
    assert_eq!(
        block_on(identity.set_password(&earlier, &right())),
        Err(AppError::NotFound)
    );
    block_on(identity.set_password(&link, &right())).unwrap();
    let session = block_on(identity.sign_in(&email(), &right())).unwrap().token;

    block_on(identity.create_admin(&email())).unwrap();

    assert_eq!(
        block_on(identity.authenticate(&session, Client::Web)),
        Err(AppError::Unauthenticated)
    );
    assert_eq!(
        block_on(identity.sign_in(&email(), &right())).err(),
        Some(AppError::Unauthenticated)
    );
}

#[test]
fn a_wrong_password_fails_and_writes_one_event_with_the_member() {
    let (identity, ports) = with_admin();
    assert_eq!(
        block_on(identity.sign_in(&email(), &wrong())).err(),
        Some(AppError::Unauthenticated)
    );
    assert_eq!(ports.events()[2..], [(Some(member_id(0)), AuditAction::SignInFailed)]);
}

#[test]
fn an_unknown_email_fails_after_the_same_work_and_writes_one_event_without_a_member() {
    let (identity, ports) = identity();
    let stranger = Email::parse("stranger@example.org").unwrap();
    assert_eq!(
        block_on(identity.sign_in(&stranger, &right())).err(),
        Some(AppError::Unauthenticated)
    );
    assert_eq!(ports.verifications.load(Ordering::Relaxed), 1);
    assert_eq!(ports.events(), [(None, AuditAction::SignInFailed)]);
}

#[test]
fn the_sixth_try_after_5_failures_in_15_minutes_must_wait_until_the_first_failure_is_15_minutes_old() {
    let (identity, ports) = with_admin();
    for _ in 0..5 {
        assert_eq!(
            block_on(identity.sign_in(&email(), &wrong())).err(),
            Some(AppError::Unauthenticated)
        );
        ports.advance(MINUTE);
    }
    assert_eq!(
        block_on(identity.sign_in(&email(), &right())).err(),
        Some(AppError::RateLimited(10 * MINUTE))
    );
    assert_eq!(ports.verifications.load(Ordering::Relaxed), 5);

    ports.advance(10 * MINUTE);
    assert!(block_on(identity.sign_in(&email(), &right())).is_ok());
}

#[test]
fn failures_of_one_email_do_not_limit_another_email() {
    let (identity, _) = with_admin();
    let stranger = Email::parse("stranger@example.org").unwrap();
    for _ in 0..5 {
        block_on(identity.sign_in(&stranger, &wrong())).unwrap_err();
    }
    assert!(block_on(identity.sign_in(&email(), &right())).is_ok());
}

#[test]
fn successful_sign_ins_are_not_limited() {
    let (identity, _) = with_admin();
    for _ in 0..6 {
        assert!(block_on(identity.sign_in(&email(), &right())).is_ok());
    }
}

#[test]
fn a_revoked_session_fails_as_revoked_so_the_device_deletes_its_offline_storage() {
    let (identity, ports) = with_admin();
    let session = block_on(identity.sign_in(&email(), &right())).unwrap().token;
    for stored in ports.state.lock().unwrap().sessions.values_mut() {
        stored.revoked = true;
    }
    assert_eq!(
        block_on(identity.authenticate(&session, Client::Web)),
        Err(AppError::SessionRevoked)
    );
}

#[test]
fn a_member_who_must_set_up_mfa_only_sets_it_up_or_signs_out() {
    let (identity, ports) = with_admin();
    let session = block_on(identity.sign_in(&email(), &right())).unwrap().token;
    ports.state.lock().unwrap().mfa = Some(MfaPolicy::Required);
    assert_eq!(
        block_on(identity.authenticate(&session, Client::Web)),
        Err(AppError::MfaRequired)
    );
    assert_eq!(
        block_on(identity.authorize_app(&session, challenge_of(&verifier("v")))).err(),
        Some(AppError::MfaRequired)
    );
    let actor = block_on(identity.authenticate_without_mfa(&session, Client::Web)).unwrap();
    assert_eq!(actor.member, member_id(0));
    assert_eq!(block_on(identity.sign_out(&session, Client::Web)), Ok(()));
    assert_eq!(
        block_on(identity.authenticate_without_mfa(&session, Client::Web)),
        Err(AppError::Unauthenticated)
    );
}

#[test]
fn an_unknown_session_token_does_not_authenticate() {
    let (identity, _) = with_admin();
    assert_eq!(
        block_on(identity.authenticate(&unknown_token(), Client::Web)),
        Err(AppError::Unauthenticated)
    );
}

#[test]
fn a_session_ends_after_30_days_without_use() {
    let (identity, ports) = with_admin();
    let session = block_on(identity.sign_in(&email(), &right())).unwrap().token;
    ports.advance(29 * DAY);
    assert!(block_on(identity.authenticate(&session, Client::Web)).is_ok());
    ports.advance(30 * DAY);
    assert_eq!(
        block_on(identity.authenticate(&session, Client::Web)),
        Err(AppError::Unauthenticated)
    );
}

#[test]
fn a_session_in_use_ends_90_days_after_the_sign_in() {
    let (identity, ports) = with_admin();
    let session = block_on(identity.sign_in(&email(), &right())).unwrap().token;
    for _ in 0..4 {
        ports.advance(20 * DAY);
        assert!(block_on(identity.authenticate(&session, Client::Web)).is_ok());
    }
    ports.advance(10 * DAY);
    assert_eq!(
        block_on(identity.authenticate(&session, Client::Web)),
        Err(AppError::Unauthenticated)
    );
}

#[test]
fn signing_out_ends_the_session_and_writes_one_event() {
    let (identity, ports) = with_admin();
    let session = block_on(identity.sign_in(&email(), &right())).unwrap().token;
    assert_eq!(block_on(identity.sign_out(&session, Client::Web)), Ok(()));
    assert_eq!(
        block_on(identity.authenticate(&session, Client::Web)),
        Err(AppError::Unauthenticated)
    );
    assert_eq!(ports.events()[3..], [(Some(member_id(0)), AuditAction::SignedOut)]);
    assert_eq!(
        block_on(identity.sign_out(&session, Client::Web)),
        Err(AppError::Unauthenticated)
    );
}

#[test]
fn signing_out_ends_an_app_session_only_with_its_client() {
    let (identity, _) = with_admin();
    let web = block_on(identity.sign_in(&email(), &right())).unwrap().token;
    let code = block_on(identity.authorize_app(&web, challenge_of(&verifier("v")))).unwrap();
    let app = block_on(identity.start_app_session(&code, &verifier("v"))).unwrap();
    assert_eq!(
        block_on(identity.sign_out(&app, Client::Web)),
        Err(AppError::Unauthenticated)
    );
    assert_eq!(block_on(identity.sign_out(&app, Client::App)), Ok(()));
    assert_eq!(
        block_on(identity.authenticate(&app, Client::App)),
        Err(AppError::Unauthenticated)
    );
    assert!(block_on(identity.authenticate(&web, Client::Web)).is_ok());
}

#[test]
fn each_use_case_passes_on_the_store_error() {
    let (identity, ports) = with_admin();
    let session = block_on(identity.sign_in(&email(), &right())).unwrap().token;
    ports.state.lock().unwrap().down = true;
    let down = AppError::Unavailable("database".to_owned());
    assert_eq!(block_on(identity.create_admin(&email())).err(), Some(down.clone()));
    assert_eq!(
        block_on(identity.set_password(&unknown_token(), &right())),
        Err(down.clone())
    );
    assert_eq!(block_on(identity.sign_in(&email(), &right())).err(), Some(down.clone()));
    assert_eq!(
        block_on(identity.authenticate(&session, Client::Web)),
        Err(down.clone())
    );
    assert_eq!(block_on(identity.sign_out(&session, Client::Web)), Err(down.clone()));
    assert_eq!(
        block_on(identity.authorize_app(&session, challenge_of(&verifier("v")))).err(),
        Some(down.clone())
    );
    assert_eq!(
        block_on(identity.start_app_session(&unknown_token(), &verifier("v"))).err(),
        Some(down)
    );
}

/// An administrator with the password `right()`, a web session and an App authorization code for `verifier("v")`.
fn with_app_authorization() -> (Identity, Arc<InMemory>, Token) {
    let (identity, ports) = with_admin();
    let web = block_on(identity.sign_in(&email(), &right())).unwrap().token;
    let code = block_on(identity.authorize_app(&web, challenge_of(&verifier("v")))).unwrap();
    (identity, ports, code)
}

#[test]
fn the_app_exchanges_the_code_and_the_verifier_for_an_app_session() {
    let (identity, ports, code) = with_app_authorization();
    let session = block_on(identity.start_app_session(&code, &verifier("v"))).unwrap();
    assert_eq!(
        block_on(identity.authenticate(&session, Client::App)).map(|actor| actor.member),
        Ok(member_id(0))
    );
    assert_eq!(
        ports.events()[3..],
        [(Some(member_id(0)), AuditAction::SignInSucceeded)]
    );
}

#[test]
fn an_app_session_does_not_authenticate_as_a_web_session_and_the_reverse() {
    let (identity, _, code) = with_app_authorization();
    let app = block_on(identity.start_app_session(&code, &verifier("v"))).unwrap();
    let web = block_on(identity.sign_in(&email(), &right())).unwrap().token;
    assert_eq!(
        block_on(identity.authenticate(&app, Client::Web)),
        Err(AppError::Unauthenticated)
    );
    assert_eq!(
        block_on(identity.authenticate(&web, Client::App)),
        Err(AppError::Unauthenticated)
    );
}

#[test]
fn only_a_web_session_authorizes_the_app() {
    let (identity, _, code) = with_app_authorization();
    let app = block_on(identity.start_app_session(&code, &verifier("v"))).unwrap();
    assert_eq!(
        block_on(identity.authorize_app(&app, challenge_of(&verifier("v")))).err(),
        Some(AppError::Unauthenticated)
    );
    assert_eq!(
        block_on(identity.authorize_app(&unknown_token(), challenge_of(&verifier("v")))).err(),
        Some(AppError::Unauthenticated)
    );
}

#[test]
fn a_code_starts_one_app_session_only() {
    let (identity, _, code) = with_app_authorization();
    block_on(identity.start_app_session(&code, &verifier("v"))).unwrap();
    assert_eq!(
        block_on(identity.start_app_session(&code, &verifier("v"))).err(),
        Some(AppError::Unauthenticated)
    );
}

#[test]
fn a_wrong_verifier_starts_no_app_session_and_uses_the_code_up() {
    let (identity, _, code) = with_app_authorization();
    assert_eq!(
        block_on(identity.start_app_session(&code, &verifier("w"))).err(),
        Some(AppError::Unauthenticated)
    );
    assert_eq!(
        block_on(identity.start_app_session(&code, &verifier("v"))).err(),
        Some(AppError::Unauthenticated)
    );
}

#[test]
fn a_code_expires_after_5_minutes() {
    let (identity, ports, code) = with_app_authorization();
    ports.advance(5 * MINUTE);
    assert_eq!(
        block_on(identity.start_app_session(&code, &verifier("v"))).err(),
        Some(AppError::Unauthenticated)
    );
}

#[test]
fn a_new_setup_link_removes_the_codes_of_the_member() {
    let (identity, _, code) = with_app_authorization();
    block_on(identity.create_admin(&email())).unwrap();
    assert_eq!(
        block_on(identity.start_app_session(&code, &verifier("v"))).err(),
        Some(AppError::Unauthenticated)
    );
}
