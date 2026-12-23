use std::time::SystemTime;

use application::error::{AppError, PortFuture};
use application::identity::{FirstFactor, SignInLinkStore};
use domain::audit::AuditEvent;
use domain::identity::{Email, TokenHash};
use domain::shared::{MemberId, SignInAttemptId};
use time::OffsetDateTime;

use super::PgIdentityStore;
use crate::job;
use crate::postgres::port;

impl PgIdentityStore {
    async fn insert_attempt(
        &self,
        browser: TokenHash,
        email: &Email,
        expires_at: SystemTime,
    ) -> Result<(), sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        // shortcut: deletes old attempts here instead of in a cleanup job; move it to that job when selah has one.
        sqlx::query!(
            "DELETE FROM sign_in_attempt WHERE expires_at < $1::timestamptz - interval '1 day'",
            OffsetDateTime::from(expires_at),
        )
        .execute(&mut *transaction)
        .await?;
        let attempt = sqlx::query_scalar!(
            "INSERT INTO sign_in_attempt (browser_hash, email, expires_at) VALUES ($1, $2, $3) RETURNING id",
            browser.0.as_slice(),
            email.as_str(),
            OffsetDateTime::from(expires_at),
        )
        .fetch_one(&mut *transaction)
        .await?;
        job::queue_sign_in_link(&mut *transaction, SignInAttemptId::new(attempt)).await?;
        transaction.commit().await
    }

    async fn find_recipient(&self, attempt: SignInAttemptId, now: SystemTime) -> Result<Option<Email>, sqlx::Error> {
        let email = sqlx::query_scalar!(
            "SELECT m.email FROM sign_in_attempt a JOIN member m ON m.email = a.email
             WHERE a.id = $1 AND a.used_at IS NULL AND a.expires_at > $2",
            attempt.as_uuid(),
            OffsetDateTime::from(now),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(email.and_then(|email| Email::parse(&email).ok()))
    }

    async fn update_link(&self, attempt: SignInAttemptId, link: TokenHash) -> Result<(), sqlx::Error> {
        sqlx::query!(
            "UPDATE sign_in_attempt SET link_hash = $2 WHERE id = $1",
            attempt.as_uuid(),
            link.0.as_slice(),
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn find_link_member(
        &self,
        browser: TokenHash,
        link: TokenHash,
        now: SystemTime,
    ) -> Result<Option<MemberId>, sqlx::Error> {
        let member = sqlx::query_scalar!(
            "SELECT m.id FROM sign_in_attempt a JOIN member m ON m.email = a.email
             WHERE a.browser_hash = $1 AND a.link_hash = $2 AND a.used_at IS NULL AND a.expires_at > $3",
            browser.0.as_slice(),
            link.0.as_slice(),
            OffsetDateTime::from(now),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(member.map(MemberId::new))
    }

    async fn use_attempt(
        &self,
        browser: TokenHash,
        link: TokenHash,
        token: TokenHash,
        event: AuditEvent,
    ) -> Result<Option<Result<FirstFactor, AppError>>, sqlx::Error> {
        let Some(member) = event.member else { return Ok(None) };
        let mut transaction = self.pool.begin().await?;
        let used = sqlx::query_scalar!(
            "UPDATE sign_in_attempt SET used_at = $3
             WHERE browser_hash = $1 AND link_hash = $2 AND used_at IS NULL AND expires_at > $3
             RETURNING id",
            browser.0.as_slice(),
            link.0.as_slice(),
            OffsetDateTime::from(event.occurred_at),
        )
        .fetch_optional(&mut *transaction)
        .await?;
        if used.is_none() {
            return Ok(None);
        }
        let next = self.insert_sign_in(&mut transaction, member, token, event).await?;
        transaction.commit().await?;
        Ok(Some(next.ok_or(AppError::PasskeyRequired)))
    }
}

impl SignInLinkStore for PgIdentityStore {
    fn start_attempt<'a>(&'a self, browser: TokenHash, email: &'a Email, expires_at: SystemTime) -> PortFuture<'a, ()> {
        Box::pin(async move { port(self.insert_attempt(browser, email, expires_at).await) })
    }

    fn recipient(&self, attempt: SignInAttemptId, now: SystemTime) -> PortFuture<'_, Option<Email>> {
        Box::pin(async move { port(self.find_recipient(attempt, now).await) })
    }

    fn set_link(&self, attempt: SignInAttemptId, link: TokenHash) -> PortFuture<'_, ()> {
        Box::pin(async move { port(self.update_link(attempt, link).await) })
    }

    fn link_member(&self, browser: TokenHash, link: TokenHash, now: SystemTime) -> PortFuture<'_, Option<MemberId>> {
        Box::pin(async move { port(self.find_link_member(browser, link, now).await) })
    }

    fn use_link(
        &self,
        browser: TokenHash,
        link: TokenHash,
        token: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, Option<FirstFactor>> {
        Box::pin(async move { port(self.use_attempt(browser, link, token, event).await)?.transpose() })
    }
}

#[cfg(test)]
mod tests;
