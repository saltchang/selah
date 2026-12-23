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
use application::idempotency::IdempotencyKey;
use application::identity::membership::{InvitationClaim, MemberStore, Membership, NewInvitation};
use application::identity::provider::{OpenIdProvider, ProviderAccount, ProviderSignIn, SignInAttempt};
use application::identity::{
    Credential, Identity, IdentityStore, Mailer, PasswordHasher, SignInLinkStore, SignInLinks, TokenSource,
};
use application::library::person::PersonRepository;
use application::library::score_file::{
    ByteStream, ScoreFileRepository, ScoreFileStore, StagedFile, StoredState, Upload,
};
use application::library::version::VersionRepository;
use application::search::SearchRepository;
use domain::audit::AuditEvent;
use domain::identity::{
    Client, CodeChallenge, CodeVerifier, DisplayName, Email, Invitation, InvitationStatus, MailStatus, Member,
    Password, Provider, Token, TokenHash,
};
use domain::library::{
    CatalogNumber, ContentHash, Credit, CreditRole, CreditTarget, CreditedVersion, Person, PersonCredit,
    PersonCreditKey, PersonName, Revision, ScoreFile, ScoreFormat, Version, VersionDetails, VersionKind, WorkTitle,
};
use domain::search::{PersonHit, SearchHit, SearchKey, SearchText, VersionHit};
use domain::shared::{
    Actor, InvitationId, Locale, MemberId, MusicWorkId, PersonId, Role, ScoreFileId, SignInAttemptId, VersionId,
};
use uuid::Uuid;

pub const EMAIL: &str = "admin@example.com";
pub const PASSWORD: &str = "correct horse battery";
pub const SESSION_COOKIE: &str = "__Host-selah_session";
pub const SIGN_IN_COOKIE: &str = "__Host-selah_sign_in";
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
    invitations: Vec<(Invitation, Option<TokenHash>)>,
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
}

const MEMBER: MemberId = MemberId::new(Uuid::from_u128(1));

impl Members {
    /// The numbers of Google sign-in attempts and of sign-in link attempts that the use cases started.
    pub fn started_attempts(&self) -> (usize, usize) {
        let state = self.state.lock().unwrap();
        (state.provider_attempts.len(), state.attempts.len())
    }

    fn respond<T: Send + 'static>(&self, change: impl FnOnce(&mut State) -> T) -> PortFuture<'_, T> {
        let result = match *self.down.lock().unwrap() {
            Some(error) => Err(error()),
            None => Ok(change(&mut self.state.lock().unwrap())),
        };
        Box::pin(async move { result })
    }
}

impl IdentityStore for Members {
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

    fn start_session(&self, _: MemberId, session: TokenHash, client: Client, _: AuditEvent) -> PortFuture<'_, ()> {
        self.respond(move |state| state.sessions.push((session, client)))
    }

    fn touch_session(
        &self,
        session: TokenHash,
        client: Client,
        _: SystemTime,
        _: SystemTime,
        _: SystemTime,
    ) -> PortFuture<'_, Option<Actor>> {
        let role = if self.viewer.load(Ordering::Relaxed) {
            Role::Viewer
        } else {
            Role::Administrator
        };
        let actor = Actor { member: MEMBER, role };
        let revoked = self.revoked.load(Ordering::Relaxed);
        self.respond(move |state| (!revoked && state.sessions.contains(&(session, client))).then_some(actor))
    }

    fn session_revoked(&self, _: TokenHash) -> PortFuture<'_, bool> {
        let revoked = self.revoked.load(Ordering::Relaxed);
        self.respond(move |_| revoked)
    }

    fn end_session(&self, session: TokenHash, _: AuditEvent) -> PortFuture<'_, ()> {
        self.respond(move |state| state.sessions.retain(|(known, _)| *known != session))
    }

    fn authorize_app(
        &self,
        code: TokenHash,
        _: MemberId,
        challenge: CodeChallenge,
        _: SystemTime,
    ) -> PortFuture<'_, ()> {
        self.respond(move |state| state.app_authorizations.push((code, challenge)))
    }

    fn use_app_authorization(
        &self,
        code: TokenHash,
        _: SystemTime,
    ) -> PortFuture<'_, Option<(MemberId, CodeChallenge)>> {
        self.respond(move |state| {
            let index = state.app_authorizations.iter().position(|(known, _)| *known == code)?;
            Some((MEMBER, state.app_authorizations.remove(index).1))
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

    fn use_link(&self, browser: TokenHash, link: TokenHash, session: TokenHash, _: AuditEvent) -> PortFuture<'_, bool> {
        self.respond(move |state| {
            let Some(attempt) = state.open_attempt(browser, link) else {
                return false;
            };
            attempt.used = true;
            state.sessions.push((session, Client::Web));
            true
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
    let session = identity
        .sign_in(&Email::parse(EMAIL).unwrap(), &password)
        .await
        .unwrap();
    format!("{SESSION_COOKIE}={}", session.expose())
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
            files.retain(|file| file.score_type != upload.score_type);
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
        let (revision, details) = self.details.lock().unwrap().clone().unwrap_or_else(|| {
            let details = VersionDetails {
                catalog_number: CatalogNumber::new(1).unwrap(),
                kind: VersionKind::Translation,
                language: None,
                key: None,
                time_signature: None,
                bpm: None,
                copyright: None,
            };
            (Revision(1), details)
        });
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
}

/// Finds works 1 to 51 for every text. The text is the catalog number of the first one. The texts `down` and `broken`
/// fail.
pub struct Found;

fn found(n: u32) -> SearchHit {
    let version = VersionHit {
        id: VERSION,
        catalog_number: 7,
        kind: "translation".to_owned(),
        language: Some("zh-Hant".to_owned()),
        key: None,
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

impl SearchRepository for Found {
    fn search<'a>(
        &'a self,
        text: &'a SearchText,
        after: Option<SearchKey>,
        count: usize,
    ) -> PortFuture<'a, Vec<SearchHit>> {
        let hits = (1..=51).map(found);
        let result = match text.as_str() {
            "down" => Err(AppError::Unavailable("connection refused".to_owned())),
            "broken" => Err(AppError::Unexpected("invalid row".to_owned())),
            _ => Ok(hits
                .filter(|hit| after.is_none_or(|after| hit.key > after))
                .take(count)
                .collect()),
        };
        Box::pin(async { result })
    }

    fn people<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<PersonHit>> {
        let person = PersonHit {
            id: PERSON,
            name: "John Newton".to_owned(),
        };
        Box::pin(async { Ok(vec![person]) })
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
