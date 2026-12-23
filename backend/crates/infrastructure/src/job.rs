use std::time::SystemTime;

use application::error::{AppError, PortFuture};
use application::job::{ClaimedJob, Job, JobQueue};
use domain::shared::{InvitationId, JobId, SignInAttemptId};
use sqlx::{PgExecutor, PgPool};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::postgres::{port, to_app_error};

const SEND_SIGN_IN_LINK: &str = "send_sign_in_link";
const SEND_INVITATION: &str = "send_invitation";

/// Queues the job that sends the attempt's sign-in link. A store passes its transaction, so the job commits with
/// the change.
pub(crate) async fn queue_sign_in_link(
    executor: impl PgExecutor<'_>,
    attempt: SignInAttemptId,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO job (kind, sign_in_attempt_id) VALUES ($1, $2)",
        SEND_SIGN_IN_LINK,
        attempt.as_uuid(),
    )
    .execute(executor)
    .await?;
    Ok(())
}

/// Queues the job that mails a link of the invitation, in the transaction of the store that calls it.
pub(crate) async fn queue_invitation(
    executor: impl PgExecutor<'_>,
    invitation: InvitationId,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO job (kind, invitation_id) VALUES ($1, $2)",
        SEND_INVITATION,
        invitation.as_uuid(),
    )
    .execute(executor)
    .await?;
    Ok(())
}

pub struct PgJobQueue {
    pool: PgPool,
}

impl PgJobQueue {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn claim_due(&self, now: SystemTime, lease_until: SystemTime) -> Result<Option<ClaimedJob>, AppError> {
        let row = sqlx::query!(
            "UPDATE job SET tries = tries + 1, run_at = $2
             WHERE id = (
                 SELECT id FROM job WHERE status = 'pending' AND run_at <= $1
                 ORDER BY run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
             )
             RETURNING id, kind, sign_in_attempt_id, invitation_id, tries",
            OffsetDateTime::from(now),
            OffsetDateTime::from(lease_until),
        )
        .fetch_optional(&self.pool)
        .await
        .map_err(|error| to_app_error(&error))?;
        let Some(row) = row else { return Ok(None) };
        let job = job_of(&row.kind, row.sign_in_attempt_id, row.invitation_id)?;
        let tries = u32::try_from(row.tries).map_err(|error| AppError::Unexpected(error.to_string()))?;
        Ok(Some(ClaimedJob {
            id: JobId::new(row.id),
            job,
            tries,
        }))
    }

    async fn delete(&self, job: JobId) -> Result<(), sqlx::Error> {
        sqlx::query!("DELETE FROM job WHERE id = $1", job.as_uuid())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn reschedule(&self, job: JobId, at: SystemTime, error: &str) -> Result<(), sqlx::Error> {
        sqlx::query!(
            "UPDATE job SET run_at = $2, last_error = $3 WHERE id = $1",
            job.as_uuid(),
            OffsetDateTime::from(at),
            error,
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn mark_failed(&self, job: JobId, error: &str) -> Result<(), sqlx::Error> {
        sqlx::query!(
            "UPDATE job SET status = 'failed', last_error = $2 WHERE id = $1",
            job.as_uuid(),
            error,
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}

fn job_of(kind: &str, sign_in_attempt: Option<Uuid>, invitation: Option<Uuid>) -> Result<Job, AppError> {
    match (kind, sign_in_attempt, invitation) {
        (SEND_SIGN_IN_LINK, Some(attempt), None) => Ok(Job::SendSignInLink(SignInAttemptId::new(attempt))),
        (SEND_INVITATION, None, Some(invitation)) => Ok(Job::SendInvitation(InvitationId::new(invitation))),
        _ => Err(AppError::Unexpected(format!("a job of an unknown kind: {kind}"))),
    }
}

impl JobQueue for PgJobQueue {
    fn claim(&self, now: SystemTime, lease_until: SystemTime) -> PortFuture<'_, Option<ClaimedJob>> {
        Box::pin(self.claim_due(now, lease_until))
    }

    fn complete(&self, job: JobId) -> PortFuture<'_, ()> {
        Box::pin(async move { port(self.delete(job).await) })
    }

    fn retry<'a>(&'a self, job: JobId, at: SystemTime, error: &'a str) -> PortFuture<'a, ()> {
        Box::pin(async move { port(self.reschedule(job, at, error).await) })
    }

    fn fail<'a>(&'a self, job: JobId, error: &'a str) -> PortFuture<'a, ()> {
        Box::pin(async move { port(self.mark_failed(job, error).await) })
    }
}

#[cfg(test)]
mod tests;
