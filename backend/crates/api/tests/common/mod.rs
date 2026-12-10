//! An `Identity` on in-memory ports, for the tests of the routes.
#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]
#![allow(dead_code, reason = "each test binary uses a part of this module")]

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};

use application::audit::AuditLog;
use application::clock::Clock;
use application::error::{AppError, PortFuture};
use application::identity::{Credential, Identity, IdentityStore, PasswordHasher, TokenSource};
use domain::audit::AuditEvent;
use domain::identity::{Email, Password, Token, TokenHash};
use domain::shared::{Actor, MemberId, Role};
use uuid::Uuid;

pub const EMAIL: &str = "admin@example.com";
pub const PASSWORD: &str = "correct horse battery";
pub const SESSION_COOKIE: &str = "__Host-selah_session";

#[derive(Default)]
struct State {
    password_hash: Option<String>,
    link: Option<TokenHash>,
    sessions: Vec<TokenHash>,
}

/// One member, `EMAIL`, who is an administrator, or a viewer once `viewer` is set. Each port fails once `down` is set.
#[derive(Default)]
pub struct Members {
    state: Mutex<State>,
    tokens: AtomicU64,
    pub down: Mutex<Option<fn() -> AppError>>,
    pub viewer: AtomicBool,
}

const MEMBER: MemberId = MemberId::new(Uuid::from_u128(1));

impl Members {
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

    fn start_session(&self, _: MemberId, session: TokenHash, _: AuditEvent) -> PortFuture<'_, ()> {
        self.respond(move |state| state.sessions.push(session))
    }

    fn touch_session(
        &self,
        session: TokenHash,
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
        self.respond(move |state| state.sessions.contains(&session).then_some(actor))
    }

    fn end_session(&self, session: TokenHash, _: AuditEvent) -> PortFuture<'_, ()> {
        self.respond(move |state| state.sessions.retain(|known| *known != session))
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
