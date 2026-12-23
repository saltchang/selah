use std::sync::Arc;
use std::time::{Duration, SystemTime};

use domain::shared::{InvitationId, JobId, SignInAttemptId};

use crate::clock::Clock;
use crate::error::{AppError, PortFuture};
use crate::identity::SignInLinks;
use crate::identity::membership::Membership;

/// A worker that stops in the middle of a job lets another worker claim it again after this long.
const LEASE: Duration = Duration::from_mins(5);
const FIRST_RETRY_DELAY: Duration = Duration::from_secs(30);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Job {
    SendSignInLink(SignInAttemptId),
    SendInvitation(InvitationId),
}

impl Job {
    /// The delay doubles after each failure. The last try of a sign-in link starts 7.5 minutes after the first, before
    /// the link expires. The last try of an invitation starts about 2 hours after the first, so its mail outlasts a
    /// short failure of the SMTP server.
    const fn max_tries(self) -> u32 {
        match self {
            Self::SendSignInLink(_) => 5,
            Self::SendInvitation(_) => 9,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ClaimedJob {
    pub id: JobId,
    pub job: Job,
    /// This try's number, counted from 1.
    pub tries: u32,
}

pub trait JobQueue: Send + Sync {
    /// Claims the job due first at `now`, counts a try, and leaves it to no other worker until `lease_until`.
    fn claim(&self, now: SystemTime, lease_until: SystemTime) -> PortFuture<'_, Option<ClaimedJob>>;
    fn complete(&self, job: JobId) -> PortFuture<'_, ()>;
    /// Makes the job due again at `at`.
    fn retry<'a>(&'a self, job: JobId, at: SystemTime, error: &'a str) -> PortFuture<'a, ()>;
    /// Marks the job `failed`, so no worker runs it again.
    fn fail<'a>(&'a self, job: JobId, error: &'a str) -> PortFuture<'a, ()>;
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Outcome {
    /// No job was due.
    Idle,
    Completed,
    Retried {
        error: String,
        at: SystemTime,
    },
    Failed {
        error: String,
    },
}

/// Runs background jobs one at a time.
// shortcut: runs only jobs that send mail, so the server starts it only with SMTP configured; start it always with the first job that sends none.
pub struct Worker {
    queue: Arc<dyn JobQueue>,
    sign_in_links: Arc<SignInLinks>,
    membership: Arc<Membership>,
    clock: Arc<dyn Clock>,
}

impl Worker {
    #[must_use]
    pub fn new(
        queue: Arc<dyn JobQueue>,
        sign_in_links: Arc<SignInLinks>,
        membership: Arc<Membership>,
        clock: Arc<dyn Clock>,
    ) -> Self {
        Self {
            queue,
            sign_in_links,
            membership,
            clock,
        }
    }

    /// Runs the job due first, if any. A job that fails with `AppError::Unavailable` is retried after 30 seconds,
    /// then after a delay that doubles each time, and marked `failed` after the last try of its kind. Any other error
    /// marks it `failed` at once.
    ///
    /// # Errors
    ///
    /// Returns the queue's error.
    pub async fn run_next(&self) -> Result<Outcome, AppError> {
        let now = self.clock.now();
        let Some(claimed) = self.queue.claim(now, now + LEASE).await? else {
            return Ok(Outcome::Idle);
        };
        let Err(error) = self.run(claimed.job).await else {
            self.queue.complete(claimed.id).await?;
            return Ok(Outcome::Completed);
        };
        let retryable = matches!(error, AppError::Unavailable(_));
        let error = format!("{error:?}");
        if !retryable || claimed.tries >= claimed.job.max_tries() {
            self.queue.fail(claimed.id, &error).await?;
            return Ok(Outcome::Failed { error });
        }
        let at = self.clock.now() + FIRST_RETRY_DELAY * 2u32.pow(claimed.tries - 1);
        self.queue.retry(claimed.id, at, &error).await?;
        Ok(Outcome::Retried { error, at })
    }

    async fn run(&self, job: Job) -> Result<(), AppError> {
        match job {
            Job::SendSignInLink(attempt) => self.sign_in_links.send(attempt).await,
            Job::SendInvitation(invitation) => self.membership.send(invitation).await,
        }
    }
}

#[cfg(test)]
mod tests;
