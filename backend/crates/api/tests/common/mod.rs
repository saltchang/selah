//! An `Identity` on in-memory ports, for the tests of the routes.
#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]
#![allow(dead_code, reason = "each test binary uses a part of this module")]

use std::hash::{DefaultHasher, Hash, Hasher};
use std::ops::Range;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};

use application::audit::AuditLog;
use application::clock::Clock;
use application::error::{AppError, PortFuture};
use application::idempotency::{IdempotencyKey, IdempotentRequest};
use application::identity::membership::{InvitationClaim, MemberStore, Membership, NewInvitation};
use application::identity::passkey::{
    OtherSignIns, PasskeyAttempt, PasskeyChallenge, PasskeyClaim, PasskeyCredential, PasskeyStore, PasskeyVerifier,
    Passkeys, Removal, StoredPasskey,
};
use application::identity::provider::{OpenIdProvider, ProviderAccount, ProviderSignIn, SignInAttempt};
use application::identity::{
    Credential, FirstFactor, Identity, IdentityStore, Mailer, NewSecret, PasswordHasher, Proof, Session,
    SignInLinkStore, SignInLinks, TokenSource, Totp, TotpSecrets, TotpStatus, TotpStore, VerificationMethods,
};
use application::library::link::WorkLinkRepository;
use application::library::person::PersonRepository;
use application::library::recent::RecentVersionRepository;
use application::library::score_file::{
    ByteStream, ScoreFileRepository, ScoreFileStore, StagedFile, StoredState, Upload,
};
use application::library::version::VersionRepository;
use application::search::SearchRepository;
use domain::audit::AuditEvent;
use domain::identity::{
    Client, CodeChallenge, CodeVerifier, DisplayName, Email, Invitation, InvitationStatus, MailStatus, Member, Passkey,
    PasskeyName, Password, Provider, RecoveryCode, Token, TokenHash, TotpCode,
};
use domain::library::{
    CatalogNumber, ContentHash, Credit, CreditRole, CreditTarget, CreditedVersion, MusicWorkSummary, Person,
    PersonCredit, PersonCreditKey, PersonName, RecentVersion, RelatedPair, RelatedWork, Revision, ScoreFile,
    ScoreFormat, ScriptureBook, ScripturePassage, ScriptureReference, Theme, ThemeName, Version, VersionChange,
    VersionDetails, VersionKind, WorkTitle,
};
use domain::search::{
    FilterOptions, LyricsHit, PersonHit, SearchFilters, SearchHit, SearchKey, SearchQuery, SearchText, ThemeHit,
    VersionHit,
};
use domain::shared::{
    Actor, InvitationId, Locale, MemberId, MusicWorkId, PasskeyId, PersonId, Role, ScoreFileId, ScriptureReferenceId,
    SignInAttemptId, ThemeId, VersionId,
};
use uuid::Uuid;

pub const EMAIL: &str = "admin@example.com";
pub const PASSWORD: &str = "correct horse battery";
pub const SESSION_COOKIE: &str = "__Host-selah_session";
pub const SIGN_IN_COOKIE: &str = "__Host-selah_sign_in";
pub const WRONG_CODE: &str = "000000";
pub const CODE: &str = "google code";

#[derive(Default)]
struct State {
    password_hash: Option<String>,
    link: Option<TokenHash>,
    sessions: Vec<(TokenHash, Client)>,
    app_authorizations: Vec<(TokenHash, CodeChallenge)>,
    provider_attempts: Vec<(TokenHash, SignInAttempt)>,
    nonce: Option<String>,
    attempts: Vec<Attempt>,
    mailed: Vec<String>,
    totp: Option<StoredTotp>,
    pending: Vec<TokenHash>,
    invitations: Vec<(Invitation, Option<TokenHash>)>,
    passkey_attempts: Vec<(TokenHash, PasskeyAttempt)>,
    passkeys: Vec<Passkey>,
}

impl State {
    /// Changes the pending invitation that matches, and tells whether there is one.
    fn change_invitation(
        &mut self,
        matches: impl Fn(&Invitation) -> bool,
        change: impl FnOnce(&mut Invitation, &mut Option<TokenHash>),
    ) -> bool {
        let found = self
            .invitations
            .iter_mut()
            .find(|(invitation, _)| invitation.status == InvitationStatus::Pending && matches(invitation));
        found.map(|(invitation, link)| change(invitation, link)).is_some()
    }
}

#[derive(Default)]
struct StoredTotp {
    enabled: bool,
    last_time_step: i64,
    recovery_codes: Vec<TokenHash>,
}

struct Attempt {
    browser: TokenHash,
    email: Email,
    link: Option<TokenHash>,
    used: bool,
}

/// One member, `EMAIL`, who is an administrator, or a viewer once `viewer` is set. Each port fails once `down` is set.
#[derive(Default)]
pub struct Members {
    state: Mutex<State>,
    tokens: AtomicU64,
    pub down: Mutex<Option<fn() -> AppError>>,
    pub viewer: AtomicBool,
    pub revoked: AtomicBool,
    /// The member must set up MFA.
    pub needs_mfa: AtomicBool,
    /// The member must have MFA, and each removal takes the last one.
    pub keeps_mfa: AtomicBool,
    /// The member last verified their identity too long ago. A re-authentication clears it.
    pub needs_reauthentication: AtomicBool,
}

const MEMBER: MemberId = MemberId::new(Uuid::from_u128(1));
/// A member whose MFA an administrator can reset.
const OTHER_MEMBER: MemberId = MemberId::new(Uuid::from_u128(2));

impl Members {
    /// The numbers of Google sign-in attempts and of sign-in link attempts that the use cases started.
    pub fn started_attempts(&self) -> (usize, usize) {
        let state = self.state.lock().unwrap();
        (state.provider_attempts.len(), state.attempts.len())
    }

    pub fn started_passkey_attempts(&self) -> usize {
        self.state.lock().unwrap().passkey_attempts.len()
    }

    fn respond<T: Send + 'static>(&self, change: impl FnOnce(&mut State) -> T) -> PortFuture<'_, T> {
        let result = match *self.down.lock().unwrap() {
            Some(error) => Err(error()),
            None => Ok(change(&mut self.state.lock().unwrap())),
        };
        Box::pin(async move { result })
    }

    /// As `respond_as`, and clears `needs_reauthentication` when the change accepts what the member sent.
    fn verify(&self, session: TokenHash, change: impl FnOnce(&mut State) -> bool) -> PortFuture<'_, bool> {
        let result = self.respond_as(session, change);
        Box::pin(async move {
            let accepted = result.await?;
            self.needs_reauthentication.fetch_and(!accepted, Ordering::Relaxed);
            Ok(accepted)
        })
    }

    /// As `respond`, but fails when no session has the token.
    fn respond_as<T: Send + 'static>(
        &self,
        session: TokenHash,
        change: impl FnOnce(&mut State) -> T,
    ) -> PortFuture<'_, T> {
        let result = self.respond(move |state| {
            let is_signed_in = state.sessions.iter().any(|(known, _)| *known == session);
            is_signed_in.then(|| change(state))
        });
        Box::pin(async move { result.await?.ok_or(AppError::Unauthenticated) })
    }
}

impl State {
    fn sign_in(&mut self, token: TokenHash) -> FirstFactor {
        if self.enabled_totp().is_some() {
            self.pending.push(token);
            return FirstFactor::NeedsCode;
        }
        self.sessions.push((token, Client::Web));
        FirstFactor::SignedIn
    }

    fn enabled_totp(&mut self) -> Option<&mut StoredTotp> {
        self.totp.as_mut().filter(|totp| totp.enabled)
    }

    fn use_proof(&mut self, proof: Proof) -> Option<&mut StoredTotp> {
        let totp = self.enabled_totp()?;
        let usable = match proof {
            Proof::TimeStep(step) => totp.last_time_step < step,
            Proof::RecoveryCode(code) => totp.recovery_codes.contains(&code),
        };
        match proof {
            _ if !usable => return None,
            Proof::TimeStep(step) => totp.last_time_step = step,
            Proof::RecoveryCode(code) => totp.recovery_codes.retain(|known| *known != code),
        }
        Some(totp)
    }
}

fn count(codes: &[TokenHash]) -> u32 {
    u32::try_from(codes.len()).unwrap()
}

impl TotpStore for Members {
    fn status(&self, _: MemberId) -> PortFuture<'_, TotpStatus> {
        self.respond(|state| {
            let codes = state.enabled_totp().map(|totp| count(&totp.recovery_codes));
            TotpStatus {
                enabled: codes.is_some(),
                recovery_codes_left: codes.unwrap_or_default(),
            }
        })
    }

    fn enrol(&self, _: MemberId, session: TokenHash, _: Vec<u8>) -> PortFuture<'_, Option<Email>> {
        self.respond_as(session, |state| {
            if state.enabled_totp().is_some() {
                return None;
            }
            state.totp = Some(StoredTotp::default());
            Email::parse(EMAIL).ok()
        })
    }

    fn sealed_secret(&self, _: MemberId, enabled: bool) -> PortFuture<'_, Option<Vec<u8>>> {
        self.respond(move |state| {
            let totp = state.totp.as_ref()?;
            (totp.enabled == enabled).then(Vec::new)
        })
    }

    fn enable(
        &self,
        _: MemberId,
        session: TokenHash,
        _: Vec<u8>,
        last_time_step: i64,
        recovery_codes: Vec<TokenHash>,
        _: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.respond_as(session, move |state| {
            state.totp = Some(StoredTotp {
                enabled: true,
                last_time_step,
                recovery_codes,
            });
            true
        })
    }

    fn disable(&self, _: MemberId, proof: Proof, _: AuditEvent) -> PortFuture<'_, bool> {
        if self.keeps_mfa.load(Ordering::Relaxed) {
            return Box::pin(async { Err(AppError::LastMfa) });
        }
        self.respond(move |state| {
            let accepted = state.use_proof(proof).is_some();
            state.totp.take_if(|_| accepted);
            accepted
        })
    }

    fn replace_recovery_codes(
        &self,
        _: MemberId,
        proof: Proof,
        recovery_codes: Vec<TokenHash>,
        _: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            state
                .use_proof(proof)
                .map(|totp| totp.recovery_codes = recovery_codes)
                .is_some()
        })
    }

    fn pending_member(&self, pending: TokenHash, _: SystemTime) -> PortFuture<'_, Option<MemberId>> {
        self.respond(move |state| state.pending.contains(&pending).then_some(MEMBER))
    }

    fn finish_sign_in(
        &self,
        pending: TokenHash,
        proof: Proof,
        session: TokenHash,
        _: AuditEvent,
    ) -> PortFuture<'_, Option<u32>> {
        self.respond(move |state| {
            let left = count(&state.use_proof(proof)?.recovery_codes);
            state.pending.retain(|known| *known != pending);
            state.sessions.push((session, Client::Web));
            Some(left)
        })
    }

    fn reauthenticate_with_code(
        &self,
        _: MemberId,
        session: TokenHash,
        proof: Proof,
        _: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.verify(session, move |state| state.use_proof(proof).is_some())
    }
}

/// The TOTP code of a time step is its number. `WRONG_CODE` belongs to no time step.
impl TotpSecrets for Members {
    fn generate(&self, _: MemberId) -> Result<NewSecret, AppError> {
        Ok(NewSecret {
            secret: "A".repeat(32),
            sealed: Vec::new(),
        })
    }

    fn uri(&self, secret: &str, email: &Email) -> Result<String, AppError> {
        Ok(format!("otpauth://totp/selah:{}?secret={secret}", email.as_str()))
    }

    fn time_step(&self, _: MemberId, _: &[u8], code: &TotpCode, _: SystemTime) -> Result<Option<i64>, AppError> {
        Ok((code.expose() != WRONG_CODE).then(|| code.expose().parse().unwrap()))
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

impl IdentityStore for Members {
    fn sign_in(&self, _: MemberId, token: TokenHash, _: AuditEvent) -> PortFuture<'_, FirstFactor> {
        self.respond(move |state| state.sign_in(token))
    }

    fn administrator<'a>(&'a self, _: &'a Email) -> PortFuture<'a, MemberId> {
        self.respond(|_| MEMBER)
    }

    fn replace_credentials(&self, _: MemberId, link: TokenHash, _: SystemTime, _: AuditEvent) -> PortFuture<'_, ()> {
        self.respond(move |state| {
            *state = State {
                link: Some(link),
                ..State::default()
            };
        })
    }

    fn setup_link_member(&self, link: TokenHash, _: SystemTime) -> PortFuture<'_, Option<MemberId>> {
        self.respond(move |state| (state.link == Some(link)).then_some(MEMBER))
    }

    fn set_password<'a>(&'a self, link: TokenHash, password_hash: &'a str, _: AuditEvent) -> PortFuture<'a, bool> {
        self.respond(move |state| {
            let usable = state.link.take_if(|known| *known == link).is_some();
            if usable {
                state.password_hash = Some(password_hash.to_owned());
            }
            usable
        })
    }

    fn credential<'a>(&'a self, email: &'a Email) -> PortFuture<'a, Option<Credential>> {
        self.respond(|state| {
            (email.as_str() == EMAIL).then(|| Credential {
                member: MEMBER,
                password_hash: state.password_hash.clone(),
            })
        })
    }

    fn touch_session(
        &self,
        token: TokenHash,
        client: Client,
        _: SystemTime,
        _: SystemTime,
        _: SystemTime,
    ) -> PortFuture<'_, Option<Session>> {
        let role = if self.viewer.load(Ordering::Relaxed) {
            Role::Viewer
        } else {
            Role::Administrator
        };
        let session = Session {
            actor: Actor { member: MEMBER, role },
            needs_mfa: self.needs_mfa.load(Ordering::Relaxed),
        };
        let revoked = self.revoked.load(Ordering::Relaxed);
        self.respond(move |state| (!revoked && state.sessions.contains(&(token, client))).then_some(session))
    }

    fn session_revoked(&self, _: TokenHash) -> PortFuture<'_, bool> {
        let revoked = self.revoked.load(Ordering::Relaxed);
        self.respond(move |_| revoked)
    }

    fn end_session(&self, session: TokenHash, _: AuditEvent) -> PortFuture<'_, ()> {
        self.respond(move |state| state.sessions.retain(|(known, _)| *known != session))
    }

    fn verification_methods(&self, _: MemberId) -> PortFuture<'_, VerificationMethods> {
        self.respond(|state| VerificationMethods {
            email: Email::parse(EMAIL).unwrap(),
            password_hash: state.password_hash.clone(),
            needs_code: state.enabled_totp().is_some(),
            has_passkey: !state.passkeys.is_empty(),
        })
    }

    fn authenticated_at(&self, session: TokenHash) -> PortFuture<'_, Option<SystemTime>> {
        let at = if self.needs_reauthentication.load(Ordering::Relaxed) {
            SystemTime::UNIX_EPOCH
        } else {
            Clock::now(self)
        };
        self.respond(move |state| {
            let mut sessions = state.sessions.iter();
            sessions.any(|(known, _)| *known == session).then_some(at)
        })
    }

    fn reauthenticate(&self, _: MemberId, session: TokenHash, _: AuditEvent) -> PortFuture<'_, ()> {
        let verified = self.verify(session, |_| true);
        Box::pin(async move { verified.await.map(|_| ()) })
    }

    fn reauthenticate_app(
        &self,
        code: TokenHash,
        challenge: CodeChallenge,
        _: MemberId,
        session: TokenHash,
        _: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.verify(session, move |state| {
            let is_right = state.app_authorizations.contains(&(code, challenge));
            state.app_authorizations.retain(|(known, _)| *known != code);
            is_right
        })
    }

    fn authorize_app(
        &self,
        code: TokenHash,
        _: MemberId,
        session: TokenHash,
        challenge: CodeChallenge,
        _: SystemTime,
    ) -> PortFuture<'_, ()> {
        self.respond_as(session, move |state| state.app_authorizations.push((code, challenge)))
    }

    fn use_app_authorization(
        &self,
        code: TokenHash,
        challenge: CodeChallenge,
        session: TokenHash,
        _: SystemTime,
    ) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            let is_right = state.app_authorizations.contains(&(code, challenge));
            state.app_authorizations.retain(|(known, _)| *known != code);
            state.sessions.extend(is_right.then_some((session, Client::App)));
            is_right
        })
    }

    fn start_provider_attempt(&self, browser: TokenHash, attempt: SignInAttempt, _: SystemTime) -> PortFuture<'_, ()> {
        self.respond(move |state| state.provider_attempts.push((browser, attempt)))
    }

    fn take_provider_attempt(&self, browser: TokenHash, _: SystemTime) -> PortFuture<'_, Option<SignInAttempt>> {
        self.respond(move |state| {
            let index = state
                .provider_attempts
                .iter()
                .position(|(known, _)| *known == browser)?;
            Some(state.provider_attempts.remove(index).1)
        })
    }

    fn linked_member<'a>(&'a self, _: Provider, _: &'a str) -> PortFuture<'a, Option<MemberId>> {
        self.respond(|_| None)
    }

    fn link<'a>(&'a self, _: MemberId, _: Provider, _: &'a str, _: AuditEvent) -> PortFuture<'a, ()> {
        self.respond(|_| ())
    }
}

/// Google, which accepts the code `CODE` for the account with the email `EMAIL`.
impl OpenIdProvider for Members {
    fn authorization_url<'a>(&'a self, state: &'a str, nonce: &'a str, _: &'a str) -> PortFuture<'a, String> {
        self.respond(move |known| {
            known.nonce = Some(nonce.to_owned());
            format!("https://accounts.google.test/auth?state={state}")
        })
    }

    fn redeem<'a>(&'a self, code: &'a str, _: &'a str) -> PortFuture<'a, Option<ProviderAccount>> {
        self.respond(move |state| {
            (code == CODE).then(|| ProviderAccount {
                subject: "google subject".to_owned(),
                email: Some(EMAIL.to_owned()),
                email_verified: true,
                name: None,
                hosted_domain: Some("example.org".to_owned()),
                nonce: state.nonce.clone(),
            })
        })
    }
}

/// The credential ID of a passkey is the number in its `PasskeyId`. The member has no other way to sign in.
impl PasskeyStore for Members {
    fn passkeys(&self, _: MemberId) -> PortFuture<'_, Vec<Passkey>> {
        self.respond(|state| state.passkeys.clone())
    }

    fn registered(&self, _: MemberId) -> PortFuture<'_, (Email, Vec<Vec<u8>>)> {
        self.respond(|state| {
            let ids = state.passkeys.iter().map(|passkey| passkey.id.as_uuid().as_u128());
            let ids = ids.map(|id| vec![u8::try_from(id).unwrap()]).collect();
            (Email::parse(EMAIL).unwrap(), ids)
        })
    }

    fn start_attempt(&self, browser: TokenHash, attempt: PasskeyAttempt, _: SystemTime) -> PortFuture<'_, ()> {
        self.respond(move |state| state.passkey_attempts.push((browser, attempt)))
    }

    fn take_attempt(&self, browser: TokenHash, _: SystemTime) -> PortFuture<'_, Option<PasskeyAttempt>> {
        self.respond(move |state| {
            let mut attempts = state.passkey_attempts.iter();
            let index = attempts.position(|(known, _)| *known == browser)?;
            Some(state.passkey_attempts.remove(index).1)
        })
    }

    fn register(
        &self,
        _: MemberId,
        session: TokenHash,
        name: PasskeyName,
        credential: PasskeyCredential,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.respond_as(session, move |state| {
            let id = passkey_id(&credential.id);
            let is_new = state.passkeys.iter().all(|passkey| passkey.id != id);
            state.passkeys.extend(is_new.then_some(Passkey {
                id,
                name,
                created_at: event.occurred_at,
                last_used_at: None,
            }));
            is_new
        })
    }

    fn find<'a>(&'a self, credential_id: &'a [u8]) -> PortFuture<'a, Option<StoredPasskey>> {
        self.respond(|state| {
            let id = passkey_id(credential_id);
            let is_known = state.passkeys.iter().any(|passkey| passkey.id == id);
            is_known.then(|| StoredPasskey {
                id,
                member: MEMBER,
                credential: credential(credential_id.to_vec()),
            })
        })
    }

    fn sign_in(&self, id: PasskeyId, _: u32, session: TokenHash, event: AuditEvent) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            let Some(passkey) = state.passkeys.iter_mut().find(|passkey| passkey.id == id) else {
                return false;
            };
            passkey.last_used_at = Some(event.occurred_at);
            state.sessions.push((session, Client::Web));
            true
        })
    }

    fn reauthenticate_with_passkey(
        &self,
        _: MemberId,
        id: PasskeyId,
        _: u32,
        session: TokenHash,
        _: AuditEvent,
    ) -> PortFuture<'_, bool> {
        self.verify(session, move |state| {
            state.passkeys.iter().any(|passkey| passkey.id == id)
        })
    }

    fn remove(&self, _: MemberId, id: PasskeyId, _: OtherSignIns, _: AuditEvent) -> PortFuture<'_, Removal> {
        if self.keeps_mfa.load(Ordering::Relaxed) {
            return self.respond(|_| Removal::LastMfa);
        }
        self.respond(
            move |state| match state.passkeys.iter().position(|passkey| passkey.id == id) {
                None => Removal::Unknown,
                Some(_) if state.passkeys.len() == 1 => Removal::LastSignIn,
                Some(index) => {
                    state.passkeys.remove(index);
                    Removal::Removed
                }
            },
        )
    }
}

fn passkey_id(credential_id: &[u8]) -> PasskeyId {
    PasskeyId::new(Uuid::from_u128(u128::from(credential_id[0])))
}

fn credential(id: Vec<u8>) -> PasskeyCredential {
    PasskeyCredential {
        id,
        public_key: String::new(),
        uses: 0,
    }
}

/// The JSON that an authenticator with the credential ID `credential` returns for the attempt `purpose`.
pub fn passkey_answer(purpose: &str, credential: u8) -> serde_json::Value {
    serde_json::json!({ "credential": { "purpose": purpose, "id": credential } })
}

/// The credential ID in an answer to `state`.
fn answered(state: &str, answer: &str) -> Option<Vec<u8>> {
    let answer: serde_json::Value = serde_json::from_str(answer).unwrap();
    let id = u8::try_from(answer["id"].as_u64()?).ok()?;
    (answer["purpose"] == state).then(|| vec![id])
}

impl PasskeyVerifier for Members {
    fn start_registration(&self, _: MemberId, email: &Email, _: Vec<Vec<u8>>) -> Result<PasskeyChallenge, AppError> {
        Ok(PasskeyChallenge {
            options: format!(r#"{{"user":{{"name":"{}"}}}}"#, email.as_str()),
            state: "registration".to_owned(),
        })
    }

    fn finish_registration(&self, state: &str, answer: &str) -> Result<Option<PasskeyCredential>, AppError> {
        Ok(answered(state, answer).map(credential))
    }

    fn start_sign_in(&self, _: &[Vec<u8>]) -> Result<PasskeyChallenge, AppError> {
        Ok(PasskeyChallenge {
            options: r#"{"userVerification":"required"}"#.to_owned(),
            state: "sign-in".to_owned(),
        })
    }

    fn claim(&self, answer: &str) -> Option<PasskeyClaim> {
        answered("sign-in", answer).map(|credential_id| PasskeyClaim {
            member: MEMBER,
            credential_id,
        })
    }

    fn finish_sign_in(&self, state: &str, answer: &str, _: &PasskeyCredential) -> Result<Option<u32>, AppError> {
        Ok(answered(state, answer).map(|_| 1))
    }
}

fn attempt_index(attempt: SignInAttemptId) -> usize {
    usize::try_from(attempt.as_uuid().as_u128()).unwrap()
}

impl State {
    fn open_attempt(&mut self, browser: TokenHash, link: TokenHash) -> Option<&mut Attempt> {
        self.attempts
            .iter_mut()
            .find(|attempt| attempt.browser == browser && attempt.link == Some(link) && !attempt.used)
    }
}

/// Ignores time: every attempt stays open until it is used.
impl SignInLinkStore for Members {
    fn start_attempt<'a>(&'a self, browser: TokenHash, email: &'a Email, _: SystemTime) -> PortFuture<'a, ()> {
        self.respond(move |state| {
            state.attempts.push(Attempt {
                browser,
                email: email.clone(),
                link: None,
                used: false,
            });
        })
    }

    fn recipient(&self, attempt: SignInAttemptId, _: SystemTime) -> PortFuture<'_, Option<Email>> {
        self.respond(move |state| {
            let email = &state.attempts[attempt_index(attempt)].email;
            (email.as_str() == EMAIL).then(|| email.clone())
        })
    }

    fn set_link(&self, attempt: SignInAttemptId, link: TokenHash) -> PortFuture<'_, ()> {
        self.respond(move |state| state.attempts[attempt_index(attempt)].link = Some(link))
    }

    fn link_member(&self, browser: TokenHash, link: TokenHash, _: SystemTime) -> PortFuture<'_, Option<MemberId>> {
        self.respond(move |state| state.open_attempt(browser, link).map(|_| MEMBER))
    }

    fn use_link(
        &self,
        browser: TokenHash,
        link: TokenHash,
        token: TokenHash,
        _: AuditEvent,
    ) -> PortFuture<'_, Option<FirstFactor>> {
        self.respond(move |state| {
            state.open_attempt(browser, link)?.used = true;
            Some(state.sign_in(token))
        })
    }
}

impl Mailer for Members {
    fn send_sign_in_link<'a>(&'a self, _: &'a Email, link: &'a Token) -> PortFuture<'a, ()> {
        self.respond(|state| state.mailed.push(link.expose().to_owned()))
    }

    fn send_invitation<'a>(&'a self, _: &'a Email, link: &'a Token, _: Locale) -> PortFuture<'a, ()> {
        self.respond(|state| state.mailed.push(link.expose().to_owned()))
    }
}

/// Accepting stores no second member: it only uses the invitation up.
impl MemberStore for Members {
    fn members(&self, after: Option<MemberId>, count: usize) -> PortFuture<'_, Vec<Member>> {
        let member = Member {
            id: MEMBER,
            display_name: None,
            email: Some(Email::parse(EMAIL).unwrap()),
            role: Role::Administrator,
        };
        let is_listed = after.is_none_or(|after| after < MEMBER);
        self.respond(move |_| [member].into_iter().filter(|_| is_listed).take(count).collect())
    }

    fn reset_mfa(&self, member: MemberId, _: AuditEvent) -> PortFuture<'_, bool> {
        self.respond(move |_| member == OTHER_MEMBER)
    }

    fn invitations(&self, after: Option<InvitationId>, count: usize) -> PortFuture<'_, Vec<Invitation>> {
        self.respond(move |state| {
            let newest_first = state.invitations.iter().rev().map(|(invitation, _)| invitation.clone());
            newest_first
                .filter(|invitation| after.is_none_or(|after| invitation.id < after))
                .take(count)
                .collect()
        })
    }

    fn invite<'a>(
        &'a self,
        new: NewInvitation<'a>,
        _: Option<&'a IdempotencyKey>,
        _: AuditEvent,
    ) -> PortFuture<'a, Invitation> {
        let invited = self.respond(move |state| {
            if new.email.as_str() == EMAIL {
                return Err(AppError::Conflict);
            }
            let invitation = Invitation {
                id: InvitationId::new(Uuid::from_u128(state.invitations.len() as u128 + 1)),
                email: new.email.clone(),
                role: new.role,
                status: InvitationStatus::Pending,
                expires_at: new.expires_at,
                mail: new.mail,
            };
            state.invitations.push((invitation.clone(), None));
            Ok(invitation)
        });
        Box::pin(async move { invited.await? })
    }

    fn revoke(&self, id: InvitationId, _: AuditEvent) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            state.change_invitation(
                |invitation| invitation.id == id,
                |invitation, _| invitation.status = InvitationStatus::Revoked,
            )
        })
    }

    fn renew(&self, id: InvitationId, expires_at: SystemTime, mail: MailStatus, _: AuditEvent) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            state.change_invitation(
                |invitation| invitation.id == id,
                |invitation, link| {
                    *link = None;
                    invitation.expires_at = expires_at;
                    invitation.mail = mail;
                },
            )
        })
    }

    fn replace_link(&self, id: InvitationId, new: TokenHash, _: AuditEvent) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            state.change_invitation(|invitation| invitation.id == id, |_, link| *link = Some(new))
        })
    }

    fn prepare_mail(&self, _: InvitationId, _: TokenHash, _: SystemTime) -> PortFuture<'_, Option<(Email, Locale)>> {
        self.respond(|_| None)
    }

    fn mark_mailed(&self, _: InvitationId, _: TokenHash) -> PortFuture<'_, ()> {
        self.respond(|_| ())
    }

    fn invitation_of(&self, held: TokenHash) -> PortFuture<'_, Option<Invitation>> {
        self.respond(move |state| {
            let mut invitations = state.invitations.iter();
            let found = invitations.find(|(_, link)| *link == Some(held));
            found.map(|(invitation, _)| invitation.clone())
        })
    }

    fn accept<'a>(
        &'a self,
        claim: InvitationClaim<'a>,
        _: Option<&'a DisplayName>,
        _: Option<&'a str>,
        _: AuditEvent,
    ) -> PortFuture<'a, Option<MemberId>> {
        self.respond(move |state| {
            let mut invitations = state.invitations.iter_mut();
            let (invitation, _) = invitations.find(|(invitation, link)| {
                invitation.status == InvitationStatus::Pending
                    && match claim {
                        InvitationClaim::Link(held) => *link == Some(held),
                        InvitationClaim::Email(email) => invitation.email == *email,
                    }
            })?;
            invitation.status = InvitationStatus::Accepted;
            Some(MEMBER)
        })
    }
}

impl AuditLog for Members {
    fn record(&self, _: AuditEvent) -> PortFuture<'_, ()> {
        self.respond(|_| ())
    }
}

impl TokenSource for Members {
    fn generate(&self) -> Token {
        let number = self.tokens.fetch_add(1, Ordering::Relaxed) + 1;
        Token::parse(format!("{number:064x}")).unwrap()
    }

    fn hash(&self, token: &Token) -> TokenHash {
        let mut hash = [0; 32];
        hash.copy_from_slice(&token.expose().as_bytes()[32..]);
        TokenHash(hash)
    }

    /// The first 32 bytes of the verifier, which `challenge_of` encodes.
    fn challenge(&self, verifier: &CodeVerifier) -> CodeChallenge {
        let mut challenge = [0; 32];
        challenge.copy_from_slice(&verifier.expose().as_bytes()[..32]);
        CodeChallenge(challenge)
    }
}

/// The `code_challenge` that matches `verifier` with these ports.
pub fn challenge_of(verifier: &str) -> String {
    use base64::Engine;
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(&verifier.as_bytes()[..32])
}

impl PasswordHasher for Members {
    fn hash<'a>(&'a self, password: &'a Password) -> PortFuture<'a, String> {
        self.respond(|_| password.expose().to_owned())
    }

    fn verify<'a>(&'a self, password: &'a Password, hash: Option<&'a str>) -> PortFuture<'a, bool> {
        self.respond(move |_| hash == Some(password.expose()))
    }
}

impl Clock for Members {
    fn now(&self) -> SystemTime {
        SystemTime::UNIX_EPOCH + Duration::from_hours(24 * 365)
    }
}

pub fn identity(members: &Arc<Members>) -> Arc<Identity> {
    Arc::new(Identity::new(
        members.clone(),
        members.clone(),
        members.clone(),
        members.clone(),
        members.clone(),
    ))
}

pub fn totp(members: &Arc<Members>) -> Arc<Totp> {
    Arc::new(Totp::new(
        members.clone(),
        members.clone(),
        members.clone(),
        members.clone(),
        members.clone(),
    ))
}

/// The use cases of a deployment with SMTP.
pub fn membership(members: &Arc<Members>) -> Arc<Membership> {
    Arc::new(Membership::new(
        members.clone(),
        Some(members.clone()),
        members.clone(),
        members.clone(),
        members.clone(),
    ))
}

pub fn google(members: &Arc<Members>) -> Arc<ProviderSignIn> {
    Arc::new(ProviderSignIn::new(
        Provider::Google,
        members.clone(),
        members.clone(),
        members.clone(),
        members.clone(),
        members.clone(),
        members.clone(),
    ))
}

pub fn sign_in_links(members: &Arc<Members>) -> Arc<SignInLinks> {
    Arc::new(SignInLinks::new(
        members.clone(),
        members.clone(),
        members.clone(),
        members.clone(),
    ))
}

pub fn passkeys(members: &Arc<Members>) -> Arc<Passkeys> {
    Arc::new(Passkeys::new(
        members.clone(),
        members.clone(),
        members.clone(),
        members.clone(),
        members.clone(),
        OtherSignIns {
            sign_in_link: false,
            google: false,
        },
    ))
}

/// Runs the mail job of the latest attempt, as the worker does, and returns the link's token when a mail went out.
pub async fn mail_latest(members: &Members, links: &SignInLinks) -> Option<String> {
    let latest = members.state.lock().unwrap().attempts.len() - 1;
    let attempt = SignInAttemptId::new(Uuid::from_u128(latest as u128));
    links.send(attempt).await.unwrap();
    members.state.lock().unwrap().mailed.pop()
}

/// The token of a new setup link for `EMAIL`.
pub async fn setup_link(identity: &Identity) -> String {
    let email = Email::parse(EMAIL).unwrap();
    identity.create_admin(&email).await.unwrap().expose().to_owned()
}

/// The `Cookie` header of a new session of `EMAIL`, whose password becomes `PASSWORD`.
pub async fn session_cookie(identity: &Identity) -> String {
    let link = Token::parse(setup_link(identity).await).unwrap();
    let password = Password::parse(PASSWORD.to_owned()).unwrap();
    identity.set_password(&link, &password).await.unwrap();
    let sign_in = identity
        .sign_in(&Email::parse(EMAIL).unwrap(), &password)
        .await
        .unwrap();
    format!("{SESSION_COOKIE}={}", sign_in.token.expose())
}

/// Score files and their store in memory. Version `VERSION` exists. The store fails once `store_down` is set.
#[derive(Default)]
pub struct Scores {
    files: Mutex<Vec<ScoreFile>>,
    stored: Mutex<Vec<(ContentHash, Vec<u8>)>>,
    staged: Mutex<Vec<(String, Vec<u8>)>>,
    details: Mutex<Option<(Revision, VersionDetails)>>,
    pub store_down: AtomicBool,
}

pub const VERSION: VersionId = VersionId::new(Uuid::from_u128(7));
/// The only version of its work.
pub const ONLY_VERSION: VersionId = VersionId::new(Uuid::from_u128(9));
pub const TAKEN_NUMBER: u32 = 2;

/// A small file that starts with the PDF signature.
pub const PDF: &[u8] = b"%PDF-1.7\n0123456789abcdefghijklmnopqrstuvwxyz\n%%EOF\n";

impl Scores {
    fn available(&self) -> Result<(), AppError> {
        if self.store_down.load(Ordering::Relaxed) {
            Err(AppError::Unavailable("the store is down".to_owned()))
        } else {
            Ok(())
        }
    }
}

/// A hash that tells apart the contents these tests use.
fn hash_of(bytes: &[u8]) -> ContentHash {
    let mut hasher = DefaultHasher::new();
    bytes.hash(&mut hasher);
    let mut hash = [0; 32];
    hash[..8].copy_from_slice(&hasher.finish().to_be_bytes());
    ContentHash(hash)
}

struct Chunks(Vec<Vec<u8>>);

impl ByteStream for Chunks {
    fn next_chunk(&mut self) -> PortFuture<'_, Option<Vec<u8>>> {
        let chunk = (!self.0.is_empty()).then(|| self.0.remove(0));
        Box::pin(async move { Ok(chunk) })
    }
}

impl ScoreFileStore for Scores {
    fn stage<'a>(&'a self, bytes: &'a mut dyn ByteStream, limit: u64) -> PortFuture<'a, StagedFile> {
        Box::pin(async move {
            self.available()?;
            let mut content = Vec::new();
            while let Some(chunk) = bytes.next_chunk().await? {
                content.extend(chunk);
            }
            if content.len() as u64 > limit {
                return Err(AppError::TooLarge);
            }
            let name = format!("staged-{}", self.staged.lock().unwrap().len());
            let file = StagedFile {
                name: name.clone(),
                hash: hash_of(&content),
                size: content.len() as u64,
                first_bytes: content.iter().copied().take(ScoreFormat::SIGNATURE_BYTES).collect(),
                last_bytes: content.clone(),
            };
            self.staged.lock().unwrap().push((name, content));
            Ok(file)
        })
    }

    fn keep<'a>(&'a self, staged: &'a StagedFile) -> PortFuture<'a, ()> {
        let result = self.available().map(|()| {
            let content = self
                .staged
                .lock()
                .unwrap()
                .iter()
                .find(|(name, _)| *name == staged.name)
                .unwrap()
                .1
                .clone();
            self.stored.lock().unwrap().push((staged.hash, content));
        });
        Box::pin(async move { result })
    }

    fn discard(&self, _: StagedFile) -> PortFuture<'_, ()> {
        Box::pin(async { Ok(()) })
    }

    fn discard_staged_before(&self, _: SystemTime) -> PortFuture<'_, ()> {
        Box::pin(async { Ok(()) })
    }

    fn read(&self, hash: ContentHash, range: Range<u64>) -> PortFuture<'_, Box<dyn ByteStream>> {
        let result = self.available().map(|()| {
            let stored = self.stored.lock().unwrap();
            let content = &stored.iter().find(|(known, _)| *known == hash).unwrap().1;
            let part = content[usize::try_from(range.start).unwrap()..usize::try_from(range.end).unwrap()].to_vec();
            Box::new(Chunks(part.chunks(10).map(<[u8]>::to_vec).collect())) as Box<dyn ByteStream>
        });
        Box::pin(async move { result })
    }

    fn remove(&self, _: ContentHash) -> PortFuture<'_, ()> {
        Box::pin(async { Ok(()) })
    }

    fn check(&self, _: ContentHash) -> PortFuture<'_, StoredState> {
        Box::pin(async { Ok(StoredState::Intact) })
    }
}

impl ScoreFileRepository for Scores {
    fn attach<'a>(
        &'a self,
        upload: Upload<'a>,
        store: &'a dyn ScoreFileStore,
        _: AuditEvent,
    ) -> PortFuture<'a, ScoreFile> {
        Box::pin(async move {
            if upload.version != VERSION {
                return Err(AppError::NotFound);
            }
            store.keep(upload.file).await?;
            let mut files = self.files.lock().unwrap();
            files.retain(|file| (file.score_type, file.format) != (upload.score_type, upload.format));
            let file = ScoreFile {
                id: ScoreFileId::new(Uuid::from_u128(100 + files.len() as u128)),
                version: upload.version,
                score_type: upload.score_type,
                format: upload.format,
                hash: upload.file.hash,
                size: upload.file.size,
            };
            files.push(file.clone());
            Ok(file)
        })
    }

    fn find(&self, id: ScoreFileId) -> PortFuture<'_, ScoreFile> {
        let found = self.files.lock().unwrap().iter().find(|file| file.id == id).cloned();
        Box::pin(async move { found.ok_or(AppError::NotFound) })
    }

    fn sweep<'a>(&'a self, _: SystemTime, _: SystemTime, _: &'a dyn ScoreFileStore) -> PortFuture<'a, usize> {
        Box::pin(async { Ok(0) })
    }

    fn stored(&self) -> PortFuture<'_, Vec<ContentHash>> {
        Box::pin(async { Ok(Vec::new()) })
    }
}

impl Scores {
    /// The version `VERSION` with the uploaded score files, as the last update left it.
    fn version(&self) -> Version {
        let (revision, details) = self
            .details
            .lock()
            .unwrap()
            .clone()
            .unwrap_or_else(|| (Revision(1), VersionDetails::empty(CatalogNumber::new(1).unwrap())));
        Version {
            id: VERSION,
            work: MusicWorkId::new(Uuid::from_u128(1)),
            revision,
            details,
            score_files: self.files.lock().unwrap().clone(),
        }
    }
}

/// `VERSION` of work 1. Another version has the catalog number `TAKEN_NUMBER`.
impl VersionRepository for Scores {
    fn of_work(&self, work: MusicWorkId) -> PortFuture<'_, Vec<Version>> {
        let version = self.version();
        let result = (version.work == work).then(|| vec![version]).ok_or(AppError::NotFound);
        Box::pin(async move { result })
    }

    fn find(&self, id: VersionId) -> PortFuture<'_, Version> {
        let result = (id == VERSION).then(|| self.version()).ok_or(AppError::NotFound);
        Box::pin(async move { result })
    }

    fn update<'a>(
        &'a self,
        _: VersionId,
        revision: Revision,
        details: &'a VersionDetails,
        _: AuditEvent,
    ) -> PortFuture<'a, Version> {
        Box::pin(async move {
            if details.catalog_number.get() == TAKEN_NUMBER {
                return Err(AppError::CatalogNumberTaken);
            }
            *self.details.lock().unwrap() = Some((Revision(revision.0 + 1), details.clone()));
            Ok(self.version())
        })
    }

    /// Answers with `VERSION` without storing it.
    fn create<'a>(
        &'a self,
        work: MusicWorkId,
        version: &'a VersionChange,
        _: Option<&'a IdempotentRequest>,
        _: AuditEvent,
    ) -> PortFuture<'a, Version> {
        let current = self.version();
        let details = version.clone().apply(current.details.clone());
        let result = match details.catalog_number.get() {
            _ if work != current.work => Err(AppError::NotFound),
            TAKEN_NUMBER => Err(AppError::CatalogNumberTaken),
            _ => Ok(Version { details, ..current }),
        };
        Box::pin(async { result })
    }

    fn delete(&self, id: VersionId, _: AuditEvent) -> PortFuture<'_, ()> {
        let result = match id {
            VERSION => Ok(()),
            ONLY_VERSION => Err(AppError::Conflict),
            _ => Err(AppError::NotFound),
        };
        Box::pin(async { result })
    }
}

/// Finds works 1 to 51 for every text. The text is the catalog number of the first one. The texts `down` and `broken`
/// fail. Without a text, it finds work 1 for `every_filter` only.
pub struct Found;

fn found(n: u32) -> SearchHit {
    let version = VersionHit {
        id: VERSION,
        catalog_number: 7,
        kind: "translation".to_owned(),
        language: Some("zh-Hant".to_owned()),
        key: None,
        lyrics_excerpt: Some("…清晨的光".to_owned()),
    };
    SearchHit {
        key: SearchKey {
            rank: u8::from(n > 1),
            work: MusicWorkId::new(Uuid::from_u128(u128::from(n))),
        },
        title: format!("Work {n}"),
        subtitle: None,
        versions: vec![version],
    }
}

pub fn every_filter() -> SearchFilters {
    let owned = |values: &[&str]| values.iter().map(|&value| value.to_owned()).collect();
    SearchFilters {
        keys: owned(&["Eb", "F#m"]),
        time_signatures: owned(&["6/8"]),
        languages: owned(&["zh-Hant"]),
        score_types: owned(&["chord", "lead"]),
        min_bpm: Some(60),
        max_bpm: Some(90),
        themes: owned(&["Caf\u{e9}"]),
    }
}

impl SearchRepository for Found {
    fn search<'a>(
        &'a self,
        query: &'a SearchQuery,
        after: Option<SearchKey>,
        count: usize,
    ) -> PortFuture<'a, Vec<SearchHit>> {
        let hits = (1..=51).map(found);
        let result = match query.text().map(SearchText::as_str) {
            Some("down") => Err(AppError::Unavailable("connection refused".to_owned())),
            Some("broken") => Err(AppError::Unexpected("invalid row".to_owned())),
            None => Ok(hits.take(usize::from(*query.filters() == every_filter())).collect()),
            _ => Ok(hits
                .filter(|hit| after.is_none_or(|after| hit.key > after))
                .take(count)
                .collect()),
        };
        Box::pin(async { result })
    }

    fn themes<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<ThemeHit>> {
        let Theme { id, name } = theme();
        let name = name.as_str().to_owned();
        Box::pin(async move { Ok(vec![ThemeHit { id, name }]) })
    }

    fn people<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<PersonHit>> {
        let person = PersonHit {
            id: PERSON,
            name: "John Newton".to_owned(),
        };
        Box::pin(async { Ok(vec![person]) })
    }

    fn lyrics<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<LyricsHit>> {
        let lyrics = LyricsHit {
            version: VERSION,
            title: "Work 1".to_owned(),
            catalog_number: 7,
            language: Some("zh-Hant".to_owned()),
            excerpt: "…清晨的光".to_owned(),
        };
        Box::pin(async { Ok(vec![lyrics]) })
    }

    fn filter_options(&self) -> PortFuture<'_, FilterOptions> {
        let filters = every_filter();
        let options = FilterOptions {
            keys: filters.keys,
            time_signatures: filters.time_signatures,
            languages: filters.languages,
            score_types: filters.score_types,
            themes: filters.themes,
            bpm: Some((60, 90)),
        };
        Box::pin(async { Ok(options) })
    }
}

/// The versions that each member opened, from the last one. Only `VERSION` and `ONLY_VERSION` exist.
#[derive(Default)]
pub struct OpenedVersions(Mutex<Vec<(MemberId, VersionId)>>);

impl RecentVersionRepository for OpenedVersions {
    fn opened_by(&self, member: MemberId, count: usize) -> PortFuture<'_, Vec<RecentVersion>> {
        let opened = self.0.lock().unwrap();
        let versions = opened.iter().filter(|(by, _)| *by == member).take(count);
        let versions = versions
            .map(|(_, id)| RecentVersion {
                id: *id,
                catalog_number: CatalogNumber::new(1).unwrap(),
                kind: VersionKind::Translation,
                language: None,
                key: None,
                work: MusicWorkId::new(Uuid::from_u128(1)),
                title: WorkTitle::parse("Work 1").unwrap(),
            })
            .collect();
        Box::pin(async { Ok(versions) })
    }

    fn record(&self, member: MemberId, version: VersionId, _: SystemTime, _: usize) -> PortFuture<'_, ()> {
        if ![VERSION, ONLY_VERSION].contains(&version) {
            return Box::pin(async { Err(AppError::NotFound) });
        }
        let mut opened = self.0.lock().unwrap();
        opened.retain(|entry| *entry != (member, version));
        opened.insert(0, (member, version));
        Box::pin(async { Ok(()) })
    }
}

/// Work 1 has one theme, one scripture reference and the related work 2. No other work exists.
pub struct Links;

fn linked<T: Send + 'static>(work: MusicWorkId, value: T) -> PortFuture<'static, T> {
    let exists = work == MusicWorkId::new(Uuid::from_u128(1));
    Box::pin(async move { exists.then_some(value).ok_or(AppError::NotFound) })
}

fn theme() -> Theme {
    Theme {
        id: ThemeId::new(Uuid::from_u128(1)),
        name: ThemeName::parse("Grace").unwrap(),
    }
}

fn reference(passage: ScripturePassage) -> ScriptureReference {
    ScriptureReference {
        id: ScriptureReferenceId::new(Uuid::from_u128(1)),
        passage,
    }
}

fn related(n: u128) -> RelatedWork {
    RelatedWork {
        id: MusicWorkId::new(Uuid::from_u128(n)),
        title: format!("Work {n}"),
        subtitle: None,
    }
}

impl WorkLinkRepository for Links {
    fn themes(&self) -> PortFuture<'_, Vec<Theme>> {
        Box::pin(async { Ok(vec![theme()]) })
    }

    fn works_with_theme<'a>(
        &'a self,
        name: &'a ThemeName,
        _: Option<MusicWorkId>,
        _: usize,
    ) -> PortFuture<'a, Vec<MusicWorkSummary>> {
        let work = MusicWorkSummary {
            id: related(1).id,
            title: WorkTitle::parse("Work 1").unwrap(),
            version_count: 1,
            revision: Revision(1),
        };
        let works = (*name == theme().name).then_some(work).into_iter().collect();
        Box::pin(async { Ok(works) })
    }

    fn themes_of(&self, work: MusicWorkId) -> PortFuture<'_, Vec<Theme>> {
        linked(work, vec![theme()])
    }

    fn add_theme<'a>(&'a self, work: MusicWorkId, name: &'a ThemeName, _: AuditEvent) -> PortFuture<'a, Theme> {
        let name = name.clone();
        linked(work, Theme { name, ..theme() })
    }

    fn remove_theme(&self, _: MusicWorkId, _: ThemeId, _: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(async { Ok(()) })
    }

    fn references_of(&self, work: MusicWorkId) -> PortFuture<'_, Vec<ScriptureReference>> {
        let psalm = ScripturePassage::new(ScriptureBook::parse("PSA").unwrap(), (23, None), (None, None));
        linked(work, vec![reference(psalm.unwrap())])
    }

    fn add_reference(
        &self,
        work: MusicWorkId,
        passage: ScripturePassage,
        _: AuditEvent,
    ) -> PortFuture<'_, ScriptureReference> {
        linked(work, reference(passage))
    }

    fn remove_reference(&self, _: MusicWorkId, _: ScriptureReferenceId, _: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(async { Ok(()) })
    }

    fn related_to(&self, work: MusicWorkId) -> PortFuture<'_, Vec<RelatedWork>> {
        linked(work, vec![related(2)])
    }

    fn relate(&self, pair: RelatedPair, _: AuditEvent) -> PortFuture<'_, Option<RelatedWork>> {
        linked(pair.work(), (pair.other() == related(2).id).then(|| related(2)))
    }

    fn unrelate(&self, _: MusicWorkId, _: MusicWorkId, _: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(async { Ok(()) })
    }
}

pub const PERSON: PersonId = PersonId::new(Uuid::from_u128(5));

/// The person `PERSON`, whom works 1 to 51 credit as the lyricist and `VERSION` as the arranger. A text or a name of
/// `down` or `broken` fails.
pub struct People;

fn person(name: &str, revision: Revision) -> Person {
    Person {
        id: PERSON,
        name: PersonName::parse(name).unwrap(),
        revision,
    }
}

fn answer<T>(text: &PersonName, value: T) -> Result<T, AppError> {
    match text.as_str() {
        "down" => Err(AppError::Unavailable("connection refused".to_owned())),
        "broken" => Err(AppError::Unexpected("invalid row".to_owned())),
        _ => Ok(value),
    }
}

fn person_exists(id: PersonId) -> Result<(), AppError> {
    (id == PERSON).then_some(()).ok_or(AppError::NotFound)
}

fn target_exists(target: CreditTarget) -> Result<(), AppError> {
    let known = [
        CreditTarget::MusicWork(MusicWorkId::new(Uuid::from_u128(1))),
        CreditTarget::Version(VERSION),
    ];
    known.contains(&target).then_some(()).ok_or(AppError::NotFound)
}

fn person_credits() -> impl Iterator<Item = PersonCredit> {
    let credit = |n: u128| PersonCredit {
        role: CreditRole::Lyricist,
        work: MusicWorkId::new(Uuid::from_u128(n)),
        title: WorkTitle::parse(&format!("Work {n}")).unwrap(),
        version: None,
    };
    let of_version = PersonCredit {
        role: CreditRole::Arranger,
        version: Some(CreditedVersion {
            id: VERSION,
            catalog_number: CatalogNumber::new(1).unwrap(),
            kind: VersionKind::Arrangement,
            language: None,
        }),
        ..credit(1)
    };
    (1..=51).map(credit).chain([of_version])
}

impl PersonRepository for People {
    fn matching<'a>(&'a self, text: &'a PersonName, _: usize) -> PortFuture<'a, Vec<Person>> {
        let result = answer(text, vec![person("John Newton", Revision(1))]);
        Box::pin(async { result })
    }

    fn find(&self, id: PersonId) -> PortFuture<'_, Person> {
        let result = person_exists(id).map(|()| person("John Newton", Revision(1)));
        Box::pin(async { result })
    }

    fn create<'a>(
        &'a self,
        name: &'a PersonName,
        _: Option<&'a IdempotencyKey>,
        _: AuditEvent,
    ) -> PortFuture<'a, Person> {
        let result = answer(name, person(name.as_str(), Revision(1)));
        Box::pin(async { result })
    }

    fn update<'a>(
        &'a self,
        _: PersonId,
        revision: Revision,
        name: &'a PersonName,
        _: AuditEvent,
    ) -> PortFuture<'a, Person> {
        let result = answer(name, person(name.as_str(), Revision(revision.0 + 1)));
        Box::pin(async { result })
    }

    fn credits_of(&self, target: CreditTarget) -> PortFuture<'_, Vec<Credit>> {
        let role = match target {
            CreditTarget::MusicWork(_) => CreditRole::Lyricist,
            CreditTarget::Version(_) => CreditRole::Arranger,
        };
        let result = target_exists(target).map(|()| {
            vec![Credit {
                role,
                person: person("John Newton", Revision(1)),
            }]
        });
        Box::pin(async { result })
    }

    fn credits_by(
        &self,
        person: PersonId,
        after: Option<PersonCreditKey>,
        count: usize,
    ) -> PortFuture<'_, Vec<PersonCredit>> {
        let result = person_exists(person).map(|()| {
            person_credits()
                .filter(|credit| after.is_none_or(|after| credit.key() > after))
                .take(count)
                .collect()
        });
        Box::pin(async { result })
    }

    fn add_credit(&self, target: CreditTarget, _: CreditRole, person: PersonId, _: AuditEvent) -> PortFuture<'_, ()> {
        let result = target_exists(target).and_then(|()| person_exists(person));
        Box::pin(async { result })
    }

    fn remove_credit(&self, _: CreditTarget, _: CreditRole, _: PersonId, _: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(async { Ok(()) })
    }
}
