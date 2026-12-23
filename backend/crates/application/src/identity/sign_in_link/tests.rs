use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use domain::identity::{CodeChallenge, CodeVerifier, TokenHash};
use uuid::Uuid;

use super::*;
use crate::tests::block_on;

const MINUTE: Duration = Duration::from_mins(1);

struct Attempt {
    browser: TokenHash,
    email: Email,
    expires_at: SystemTime,
    link: Option<TokenHash>,
    used: bool,
}

#[derive(Default)]
struct State {
    totp_members: Vec<MemberId>,
    members: Vec<Email>,
    attempts: Vec<Attempt>,
    queued: Vec<SignInAttemptId>,
    sessions: Vec<(TokenHash, MemberId)>,
    events: Vec<(Option<MemberId>, AuditAction)>,
    sent: Vec<(Email, String)>,
    mail_down: bool,
    link_races: bool,
    down: bool,
}

#[derive(Default)]
struct InMemory {
    state: Mutex<State>,
    now: Mutex<Duration>,
    tokens: AtomicU64,
}

fn member_id(index: usize) -> MemberId {
    MemberId::new(Uuid::from_u128(index as u128 + 1))
}

fn attempt_id(index: usize) -> SignInAttemptId {
    SignInAttemptId::new(Uuid::from_u128(index as u128 + 1))
}

fn attempt_index(attempt: SignInAttemptId) -> usize {
    usize::try_from(attempt.as_uuid().as_u128()).unwrap() - 1
}

impl InMemory {
    fn respond<T: Send + 'static>(&self, change: impl FnOnce(&mut State) -> T) -> PortFuture<'_, T> {
        let mut state = self.state.lock().unwrap();
        let result = if state.down {
            Err(AppError::Unavailable("database".to_owned()))
        } else {
            Ok(change(&mut state))
        };
        Box::pin(async move { result })
    }

    fn advance(&self, time: Duration) {
        *self.now.lock().unwrap() += time;
    }

    fn change(&self, change: impl FnOnce(&mut State)) {
        change(&mut self.state.lock().unwrap());
    }

    fn queued(&self) -> Vec<SignInAttemptId> {
        self.state.lock().unwrap().queued.clone()
    }

    fn sent(&self) -> Vec<(Email, String)> {
        self.state.lock().unwrap().sent.clone()
    }

    fn usable(state: &State, browser: TokenHash, link: TokenHash, now: SystemTime) -> Option<usize> {
        state
            .attempts
            .iter()
            .position(|attempt| attempt.browser == browser && attempt.link == Some(link))
            .filter(|index| !state.attempts[*index].used && state.attempts[*index].expires_at > now)
    }

    fn member_of(state: &State, email: &Email) -> Option<MemberId> {
        state.members.iter().position(|known| known == email).map(member_id)
    }
}

impl SignInLinkStore for InMemory {
    fn start_attempt<'a>(&'a self, browser: TokenHash, email: &'a Email, expires_at: SystemTime) -> PortFuture<'a, ()> {
        self.respond(move |state| {
            state.attempts.push(Attempt {
                browser,
                email: email.clone(),
                expires_at,
                link: None,
                used: false,
            });
            state.queued.push(attempt_id(state.attempts.len() - 1));
        })
    }

    fn recipient(&self, attempt: SignInAttemptId, now: SystemTime) -> PortFuture<'_, Option<Email>> {
        self.respond(move |state| {
            let attempt = &state.attempts[attempt_index(attempt)];
            let open = !attempt.used && attempt.expires_at > now;
            let email = attempt.email.clone();
            (open && Self::member_of(state, &email).is_some()).then_some(email)
        })
    }

    fn set_link(&self, attempt: SignInAttemptId, link: TokenHash) -> PortFuture<'_, ()> {
        self.respond(move |state| state.attempts[attempt_index(attempt)].link = Some(link))
    }

    fn link_member(&self, browser: TokenHash, link: TokenHash, now: SystemTime) -> PortFuture<'_, Option<MemberId>> {
        self.respond(move |state| {
            let index = Self::usable(state, browser, link, now)?;
            Self::member_of(state, &state.attempts[index].email)
        })
    }

    fn use_link(
        &self,
        browser: TokenHash,
        link: TokenHash,
        token: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, Option<FirstFactor>> {
        self.respond(move |state| {
            let usable = Self::usable(state, browser, link, event.occurred_at).filter(|_| !state.link_races);
            let (Some(index), Some(member)) = (usable, event.member) else {
                return None;
            };
            state.attempts[index].used = true;
            if state.totp_members.contains(&member) {
                return Some(FirstFactor::NeedsCode);
            }
            state.sessions.push((token, member));
            state.events.push((event.member, event.action));
            Some(FirstFactor::SignedIn)
        })
    }
}

impl Mailer for InMemory {
    fn send_sign_in_link<'a>(&'a self, to: &'a Email, link: &'a Token) -> PortFuture<'a, ()> {
        let mut state = self.state.lock().unwrap();
        let result = if state.mail_down {
            Err(AppError::Unavailable("smtp".to_owned()))
        } else {
            state.sent.push((to.clone(), link.expose().to_owned()));
            Ok(())
        };
        Box::pin(async move { result })
    }

    fn send_invitation<'a>(&'a self, _: &'a Email, _: &'a Token, _: Locale) -> PortFuture<'a, ()> {
        self.respond(|_| ())
    }
}

impl TokenSource for InMemory {
    fn generate(&self) -> Token {
        Token::parse(format!("{:064x}", self.tokens.fetch_add(1, Ordering::Relaxed) + 1)).unwrap()
    }

    fn hash(&self, token: &Token) -> TokenHash {
        let mut hash = [0; 32];
        hash.copy_from_slice(&token.expose().as_bytes()[32..]);
        TokenHash(hash)
    }

    fn challenge(&self, _: &CodeVerifier) -> CodeChallenge {
        CodeChallenge([0; 32])
    }
}

impl Clock for InMemory {
    fn now(&self) -> SystemTime {
        SystemTime::UNIX_EPOCH + *self.now.lock().unwrap()
    }
}

fn email(raw: &str) -> Email {
    Email::parse(raw).unwrap()
}

fn member() -> Email {
    email("member@example.org")
}

fn sign_in_links() -> (SignInLinks, Arc<InMemory>) {
    let ports = Arc::new(InMemory::default());
    ports.change(|state| state.members.push(member()));
    let links = SignInLinks::new(ports.clone(), ports.clone(), ports.clone(), ports.clone());
    (links, ports)
}

/// Requests a link for the member and runs the job, returning the browser's attempt token and the mailed link.
fn mailed_link(links: &SignInLinks, ports: &InMemory) -> (Token, Token) {
    let browser = block_on(links.request(&member())).unwrap();
    let attempt = *ports.queued().last().unwrap();
    block_on(links.send(attempt)).unwrap();
    let (_, link) = ports.sent().pop().unwrap();
    (browser, Token::parse(link).unwrap())
}

#[test]
fn a_member_signs_in_with_the_mailed_link_in_the_browser_that_asked_for_it() {
    let (links, ports) = sign_in_links();
    let (browser, link) = mailed_link(&links, &ports);

    let session = block_on(links.sign_in(&browser, &link)).unwrap().token;

    let state = ports.state.lock().unwrap();
    assert_eq!(state.sessions, vec![(ports.hash(&session), member_id(0))]);
    assert_eq!(state.sent[0].0, member());
    assert_eq!(state.events, vec![(Some(member_id(0)), AuditAction::SignInSucceeded)]);
}

#[test]
fn a_request_queues_one_job_and_sends_nothing_itself() {
    let (links, ports) = sign_in_links();

    block_on(links.request(&member())).unwrap();

    assert_eq!(ports.queued().len(), 1);
    assert_eq!(ports.sent(), []);
}

#[test]
fn a_known_and_an_unknown_email_get_the_same_answer_and_the_same_work() {
    let (links, ports) = sign_in_links();

    let known = block_on(links.request(&member()));
    let unknown = block_on(links.request(&email("stranger@example.org")));

    assert!(known.is_ok() && unknown.is_ok());
    assert_eq!(ports.queued().len(), 2);
}

#[test]
fn the_job_of_an_unknown_email_sends_no_mail() {
    let (links, ports) = sign_in_links();
    block_on(links.request(&email("stranger@example.org"))).unwrap();

    block_on(links.send(ports.queued()[0])).unwrap();

    assert_eq!(ports.sent(), []);
}

#[test]
fn a_link_signs_in_only_once() {
    let (links, ports) = sign_in_links();
    let (browser, link) = mailed_link(&links, &ports);
    block_on(links.sign_in(&browser, &link)).unwrap();

    assert_eq!(block_on(links.sign_in(&browser, &link)), Err(AppError::NotFound));
}

#[test]
fn a_link_expires_10_minutes_after_the_request() {
    let (links, ports) = sign_in_links();
    let (browser, link) = mailed_link(&links, &ports);
    ports.advance(10 * MINUTE);

    assert_eq!(block_on(links.sign_in(&browser, &link)), Err(AppError::NotFound));
}

#[test]
fn a_link_works_just_before_10_minutes() {
    let (links, ports) = sign_in_links();
    let (browser, link) = mailed_link(&links, &ports);
    ports.advance(Duration::from_secs(10 * 60 - 1));

    assert!(block_on(links.sign_in(&browser, &link)).is_ok());
}

#[test]
fn a_link_opened_in_another_browser_does_not_sign_in() {
    let (links, ports) = sign_in_links();
    let (_, link) = mailed_link(&links, &ports);
    let other_browser = block_on(links.request(&email("stranger@example.org"))).unwrap();

    assert_eq!(block_on(links.sign_in(&other_browser, &link)), Err(AppError::NotFound));
    assert_eq!(ports.state.lock().unwrap().sessions, []);
}

#[test]
fn a_link_that_another_request_uses_first_does_not_sign_in() {
    let (links, ports) = sign_in_links();
    let (browser, link) = mailed_link(&links, &ports);
    ports.change(|state| state.link_races = true);

    assert_eq!(block_on(links.sign_in(&browser, &link)), Err(AppError::NotFound));
}

#[test]
fn the_job_of_an_expired_attempt_sends_no_mail() {
    let (links, ports) = sign_in_links();
    block_on(links.request(&member())).unwrap();
    ports.advance(10 * MINUTE);

    block_on(links.send(ports.queued()[0])).unwrap();

    assert_eq!(ports.sent(), []);
}

#[test]
fn a_failed_send_returns_the_error_and_a_retry_mails_a_new_link_that_replaces_the_first() {
    let (links, ports) = sign_in_links();
    let browser = block_on(links.request(&member())).unwrap();
    let attempt = ports.queued()[0];
    ports.change(|state| state.mail_down = true);
    assert_eq!(
        block_on(links.send(attempt)),
        Err(AppError::Unavailable("smtp".to_owned()))
    );
    let first_link = ports.state.lock().unwrap().attempts[0].link;

    ports.change(|state| state.mail_down = false);
    block_on(links.send(attempt)).unwrap();

    let (_, link) = ports.sent().pop().unwrap();
    let link = Token::parse(link).unwrap();
    assert_ne!(Some(ports.hash(&link)), first_link);
    assert!(block_on(links.sign_in(&browser, &link)).is_ok());
}

#[test]
fn the_sixth_request_of_one_email_in_an_hour_must_wait_until_the_first_is_an_hour_old() {
    let (links, ports) = sign_in_links();
    for _ in 0..5 {
        block_on(links.request(&member())).unwrap();
        ports.advance(MINUTE);
    }

    assert_eq!(
        block_on(links.request(&member())),
        Err(AppError::RateLimited(55 * MINUTE))
    );
    assert_eq!(ports.queued().len(), 5);
    ports.advance(55 * MINUTE);
    assert!(block_on(links.request(&member())).is_ok());
}

#[test]
fn an_unknown_email_is_limited_like_a_known_one() {
    let (links, _) = sign_in_links();
    let stranger = email("stranger@example.org");
    for _ in 0..5 {
        block_on(links.request(&stranger)).unwrap();
    }

    assert!(matches!(
        block_on(links.request(&stranger)),
        Err(AppError::RateLimited(_))
    ));
    assert!(block_on(links.request(&member())).is_ok());
}

#[test]
fn each_use_case_passes_on_the_store_error() {
    let (links, ports) = sign_in_links();
    let (browser, link) = mailed_link(&links, &ports);
    ports.change(|state| state.down = true);
    let down = Err(AppError::Unavailable("database".to_owned()));

    assert_eq!(block_on(links.request(&member())).map(|_| ()), down);
    assert_eq!(block_on(links.send(attempt_id(0))), down);
    assert_eq!(block_on(links.sign_in(&browser, &link)).map(|_| ()), down);
}

#[test]
fn a_link_of_a_member_who_enabled_totp_starts_no_session() {
    let (links, ports) = sign_in_links();
    ports.change(|state| state.totp_members.push(member_id(0)));
    let (browser, link) = mailed_link(&links, &ports);
    let sign_in = block_on(links.sign_in(&browser, &link)).unwrap();
    assert_eq!(sign_in.next, FirstFactor::NeedsCode);
    assert_eq!(ports.state.lock().unwrap().sessions, []);
}
