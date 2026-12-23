use std::sync::Mutex;

use domain::audit::AuditEvent;
use domain::identity::{CodeChallenge, CodeVerifier, Email, SIGN_IN_ATTEMPT_LIFETIME, Token, TokenHash};
use domain::shared::{Actor, Locale, MemberId, Role};
use uuid::Uuid;

use super::*;
use crate::identity::tests::InMemory;
use crate::identity::{FirstFactor, Mailer, SignInLinkStore, TokenSource};
use crate::tests::block_on;

const SECOND: Duration = Duration::from_secs(1);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Row {
    Due(SystemTime),
    Failed,
}

#[derive(Default)]
struct State {
    jobs: Vec<(Row, u32)>,
    kind: Option<Job>,
    errors: Vec<String>,
    mail_failures: u32,
    mail_refused: bool,
    sent: u32,
    queue_down: bool,
}

#[derive(Default)]
struct Fake {
    state: Mutex<State>,
    now: Mutex<Duration>,
}

fn job_id(index: usize) -> JobId {
    JobId::new(Uuid::from_u128(index as u128 + 1))
}

fn index_of(job: JobId) -> usize {
    usize::try_from(job.as_uuid().as_u128()).unwrap() - 1
}

fn ready<T: Send + 'static>(result: Result<T, AppError>) -> PortFuture<'static, T> {
    Box::pin(async move { result })
}

impl Fake {
    fn change<T: Send + 'static>(&self, change: impl FnOnce(&mut State) -> T) -> PortFuture<'_, T> {
        let mut state = self.state.lock().unwrap();
        if state.queue_down {
            return ready(Err(AppError::Unavailable("database".to_owned())));
        }
        ready(Ok(change(&mut state)))
    }

    fn advance_to(&self, at: SystemTime) {
        *self.now.lock().unwrap() = at.duration_since(SystemTime::UNIX_EPOCH).unwrap();
    }

    fn rows(&self) -> Vec<(Row, u32)> {
        self.state.lock().unwrap().jobs.clone()
    }
}

impl JobQueue for Fake {
    fn claim(&self, now: SystemTime, lease_until: SystemTime) -> PortFuture<'_, Option<ClaimedJob>> {
        self.change(move |state| {
            let index = state
                .jobs
                .iter()
                .position(|(row, _)| matches!(row, Row::Due(at) if *at <= now))?;
            let sign_in_link = Job::SendSignInLink(SignInAttemptId::new(Uuid::nil()));
            let job = state.kind.unwrap_or(sign_in_link);
            let (row, tries) = &mut state.jobs[index];
            *row = Row::Due(lease_until);
            *tries += 1;
            Some(ClaimedJob {
                id: job_id(index),
                job,
                tries: *tries,
            })
        })
    }

    fn complete(&self, job: JobId) -> PortFuture<'_, ()> {
        self.change(move |state| {
            state.jobs.remove(index_of(job));
        })
    }

    fn retry<'a>(&'a self, job: JobId, at: SystemTime, error: &'a str) -> PortFuture<'a, ()> {
        self.change(move |state| {
            state.jobs[index_of(job)].0 = Row::Due(at);
            state.errors.push(error.to_owned());
        })
    }

    fn fail<'a>(&'a self, job: JobId, error: &'a str) -> PortFuture<'a, ()> {
        self.change(move |state| {
            state.jobs[index_of(job)].0 = Row::Failed;
            state.errors.push(error.to_owned());
        })
    }
}

impl SignInLinkStore for Fake {
    fn start_attempt<'a>(&'a self, _: TokenHash, _: &'a Email, _: SystemTime) -> PortFuture<'a, ()> {
        ready(Ok(()))
    }

    fn recipient(&self, _: SignInAttemptId, _: SystemTime) -> PortFuture<'_, Option<Email>> {
        ready(Ok(Email::parse("member@example.org").ok()))
    }

    fn set_link(&self, _: SignInAttemptId, _: TokenHash) -> PortFuture<'_, ()> {
        ready(Ok(()))
    }

    fn link_member(&self, _: TokenHash, _: TokenHash, _: SystemTime) -> PortFuture<'_, Option<MemberId>> {
        ready(Ok(None))
    }

    fn use_link(&self, _: TokenHash, _: TokenHash, _: TokenHash, _: AuditEvent) -> PortFuture<'_, Option<FirstFactor>> {
        ready(Ok(None))
    }
}

impl Fake {
    fn mail(&self) -> PortFuture<'static, ()> {
        let mut state = self.state.lock().unwrap();
        if state.mail_refused {
            return ready(Err(AppError::Unexpected("refused".to_owned())));
        }
        if state.mail_failures > 0 {
            state.mail_failures -= 1;
            return ready(Err(AppError::Unavailable("smtp".to_owned())));
        }
        state.sent += 1;
        ready(Ok(()))
    }
}

impl Mailer for Fake {
    fn send_sign_in_link<'a>(&'a self, _: &'a Email, _: &'a Token) -> PortFuture<'a, ()> {
        self.mail()
    }

    fn send_invitation<'a>(&'a self, _: &'a Email, _: &'a Token, _: Locale) -> PortFuture<'a, ()> {
        self.mail()
    }
}

impl TokenSource for Fake {
    fn generate(&self) -> Token {
        Token::parse("0".repeat(64)).unwrap()
    }

    fn hash(&self, _: &Token) -> TokenHash {
        TokenHash([0; 32])
    }

    fn challenge(&self, _: &CodeVerifier) -> CodeChallenge {
        CodeChallenge([0; 32])
    }
}

impl Clock for Fake {
    fn now(&self) -> SystemTime {
        SystemTime::UNIX_EPOCH + *self.now.lock().unwrap()
    }
}

fn worker_with_one_job(mail_failures: u32) -> (Worker, Arc<Fake>) {
    let fake = Arc::new(Fake::default());
    {
        let mut state = fake.state.lock().unwrap();
        state.jobs.push((Row::Due(SystemTime::UNIX_EPOCH), 0));
        state.mail_failures = mail_failures;
    }
    let links = SignInLinks::new(fake.clone(), fake.clone(), fake.clone(), fake.clone());
    let ports = Arc::new(InMemory::default());
    let membership = Membership::new(ports.clone(), Some(fake.clone()), fake.clone(), ports, fake.clone());
    let worker = Worker::new(fake.clone(), Arc::new(links), Arc::new(membership), fake.clone());
    (worker, fake)
}

fn worker_with_an_invitation(mail_failures: u32) -> (Worker, Arc<Fake>) {
    let (worker, fake) = worker_with_one_job(mail_failures);
    let admin = Actor {
        member: MemberId::new(Uuid::nil()),
        role: Role::Administrator,
    };
    let guest = Email::parse("guest@example.org").unwrap();
    let invitation = block_on(worker.membership.invite(&admin, &guest, Role::Viewer, None)).unwrap();
    fake.state.lock().unwrap().kind = Some(Job::SendInvitation(invitation.id));
    (worker, fake)
}

/// Runs the job at each time it is due, until it is no longer retried.
fn last_outcome(worker: &Worker, fake: &Fake) -> Outcome {
    let mut outcome = block_on(worker.run_next()).unwrap();
    while let Outcome::Retried { at, .. } = outcome {
        fake.advance_to(at);
        outcome = block_on(worker.run_next()).unwrap();
    }
    outcome
}

#[test]
fn an_invitation_that_is_mailed_is_completed() {
    let (worker, fake) = worker_with_an_invitation(0);

    assert_eq!(block_on(worker.run_next()), Ok(Outcome::Completed));
    assert_eq!(fake.state.lock().unwrap().sent, 1);
}

#[test]
fn an_invitation_that_fails_9_times_in_about_2_hours_is_marked_failed() {
    let (worker, fake) = worker_with_an_invitation(u32::MAX);

    let outcome = last_outcome(&worker, &fake);

    assert!(matches!(outcome, Outcome::Failed { .. }));
    assert_eq!(fake.rows(), vec![(Row::Failed, 9)]);
    assert_eq!(fake.now(), SystemTime::UNIX_EPOCH + 30 * SECOND * 255);
}

#[test]
fn a_job_that_succeeds_is_completed() {
    let (worker, fake) = worker_with_one_job(0);

    assert_eq!(block_on(worker.run_next()), Ok(Outcome::Completed));
    assert_eq!(fake.rows(), []);
    assert_eq!(fake.state.lock().unwrap().sent, 1);
}

#[test]
fn no_due_job_leaves_the_worker_idle() {
    let (worker, fake) = worker_with_one_job(0);
    fake.state.lock().unwrap().jobs[0].0 = Row::Due(SystemTime::UNIX_EPOCH + SECOND);

    assert_eq!(block_on(worker.run_next()), Ok(Outcome::Idle));
}

#[test]
fn a_failed_job_is_retried_after_30_seconds_then_after_a_doubled_delay() {
    let (worker, fake) = worker_with_one_job(2);
    let start = SystemTime::UNIX_EPOCH;

    let first = block_on(worker.run_next()).unwrap();
    assert_eq!(
        first,
        Outcome::Retried {
            error: r#"Unavailable("smtp")"#.to_owned(),
            at: start + 30 * SECOND
        }
    );
    fake.advance_to(start + 30 * SECOND - SECOND);
    assert_eq!(block_on(worker.run_next()), Ok(Outcome::Idle));
    fake.advance_to(start + 30 * SECOND);
    assert!(matches!(
        block_on(worker.run_next()),
        Ok(Outcome::Retried { at, .. }) if at == start + 90 * SECOND
    ));
    fake.advance_to(start + 90 * SECOND);
    assert_eq!(block_on(worker.run_next()), Ok(Outcome::Completed));
}

#[test]
fn a_job_that_fails_5_times_before_the_link_expires_is_marked_failed() {
    let (worker, fake) = worker_with_one_job(u32::MAX);

    let outcome = last_outcome(&worker, &fake);

    assert_eq!(
        outcome,
        Outcome::Failed {
            error: r#"Unavailable("smtp")"#.to_owned()
        }
    );
    assert_eq!(fake.rows(), vec![(Row::Failed, 5)]);
    assert_eq!(fake.now(), SystemTime::UNIX_EPOCH + 30 * SECOND * 15);
    assert!(fake.now() < SystemTime::UNIX_EPOCH + SIGN_IN_ATTEMPT_LIFETIME);
    assert_eq!(block_on(worker.run_next()), Ok(Outcome::Idle));
}

#[test]
fn a_job_that_fails_with_an_error_other_than_unavailable_is_marked_failed_at_once() {
    let (worker, fake) = worker_with_one_job(0);
    fake.state.lock().unwrap().mail_refused = true;

    assert_eq!(
        block_on(worker.run_next()),
        Ok(Outcome::Failed {
            error: r#"Unexpected("refused")"#.to_owned()
        })
    );
    assert_eq!(fake.rows(), vec![(Row::Failed, 1)]);
}

#[test]
fn a_claimed_job_is_leased_for_5_minutes() {
    let (worker, fake) = worker_with_one_job(0);
    let queue: &dyn JobQueue = fake.as_ref();
    block_on(queue.claim(SystemTime::UNIX_EPOCH, SystemTime::UNIX_EPOCH + LEASE)).unwrap();

    fake.advance_to(SystemTime::UNIX_EPOCH + LEASE - SECOND);
    assert_eq!(block_on(worker.run_next()), Ok(Outcome::Idle));
    fake.advance_to(SystemTime::UNIX_EPOCH + LEASE);
    assert_eq!(block_on(worker.run_next()), Ok(Outcome::Completed));
}

#[test]
fn the_worker_passes_on_the_queue_error() {
    let (worker, fake) = worker_with_one_job(0);
    fake.state.lock().unwrap().queue_down = true;

    assert_eq!(
        block_on(worker.run_next()),
        Err(AppError::Unavailable("database".to_owned()))
    );
}
