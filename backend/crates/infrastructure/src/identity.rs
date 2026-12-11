mod password;
mod token;

use std::time::SystemTime;

use application::error::{AppError, PortFuture};
use application::identity::{Credential, IdentityStore};
use domain::audit::AuditEvent;
use domain::identity::{Client, CodeChallenge, Email, TokenHash};
use domain::shared::MemberId;
use sqlx::PgPool;
use time::OffsetDateTime;

pub use password::Argon2Hasher;
pub use token::RandomTokens;

use crate::audit;
use crate::postgres::to_app_error;

pub struct PgIdentityStore {
    pool: PgPool,
}

impl PgIdentityStore {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn find_or_create(&self, email: &Email) -> Result<MemberId, sqlx::Error> {
        sqlx::query_scalar!(
            "INSERT INTO member (email) VALUES ($1)
             ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
             RETURNING id",
            email.as_str(),
        )
        .fetch_one(&self.pool)
        .await
        .map(MemberId::new)
    }

    async fn replace(
        &self,
        member: MemberId,
        link: TokenHash,
        expires_at: SystemTime,
        event: AuditEvent,
    ) -> Result<(), sqlx::Error> {
        let member = member.as_uuid();
        let mut transaction = self.pool.begin().await?;
        sqlx::query!("UPDATE member SET password_hash = NULL WHERE id = $1", member)
            .execute(&mut *transaction)
            .await?;
        sqlx::query!("DELETE FROM session WHERE member_id = $1", member)
            .execute(&mut *transaction)
            .await?;
        sqlx::query!("DELETE FROM app_authorization WHERE member_id = $1", member)
            .execute(&mut *transaction)
            .await?;
        sqlx::query!("DELETE FROM setup_link WHERE member_id = $1", member)
            .execute(&mut *transaction)
            .await?;
        sqlx::query!(
            "INSERT INTO setup_link (token_hash, member_id, expires_at) VALUES ($1, $2, $3)",
            link.0.as_slice(),
            member,
            OffsetDateTime::from(expires_at),
        )
        .execute(&mut *transaction)
        .await?;
        audit::insert(&mut *transaction, event).await?;
        transaction.commit().await
    }

    async fn link_member(&self, link: TokenHash, now: SystemTime) -> Result<Option<MemberId>, sqlx::Error> {
        let member = sqlx::query_scalar!(
            "SELECT member_id FROM setup_link WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2",
            link.0.as_slice(),
            OffsetDateTime::from(now),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(member.map(MemberId::new))
    }

    async fn use_link(&self, link: TokenHash, password_hash: &str, event: AuditEvent) -> Result<bool, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        let member = sqlx::query_scalar!(
            "UPDATE setup_link SET used_at = $2
             WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
             RETURNING member_id",
            link.0.as_slice(),
            OffsetDateTime::from(event.occurred_at),
        )
        .fetch_optional(&mut *transaction)
        .await?;
        let Some(member) = member else { return Ok(false) };
        sqlx::query!(
            "UPDATE member SET password_hash = $2 WHERE id = $1",
            member,
            password_hash
        )
        .execute(&mut *transaction)
        .await?;
        audit::insert(&mut *transaction, event).await?;
        transaction.commit().await?;
        Ok(true)
    }

    async fn find_credential(&self, email: &Email) -> Result<Option<Credential>, sqlx::Error> {
        let row = sqlx::query!("SELECT id, password_hash FROM member WHERE email = $1", email.as_str())
            .fetch_optional(&self.pool)
            .await?;
        Ok(row.map(|row| Credential {
            member: MemberId::new(row.id),
            password_hash: row.password_hash,
        }))
    }

    async fn insert_session(
        &self,
        member: MemberId,
        session: TokenHash,
        client: Client,
        event: AuditEvent,
    ) -> Result<(), sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        sqlx::query!(
            "INSERT INTO session (token_hash, member_id, client, created_at, last_used_at) VALUES ($1, $2, $3, $4, $4)",
            session.0.as_slice(),
            member.as_uuid(),
            client.as_str(),
            OffsetDateTime::from(event.occurred_at),
        )
        .execute(&mut *transaction)
        .await?;
        audit::insert(&mut *transaction, event).await?;
        transaction.commit().await
    }

    async fn touch(
        &self,
        session: TokenHash,
        client: Client,
        now: SystemTime,
        created_after: SystemTime,
        used_after: SystemTime,
    ) -> Result<Option<MemberId>, sqlx::Error> {
        let member = sqlx::query_scalar!(
            "UPDATE session SET last_used_at = $2
             WHERE token_hash = $1 AND created_at > $3 AND last_used_at > $4 AND client = $5
             RETURNING member_id",
            session.0.as_slice(),
            OffsetDateTime::from(now),
            OffsetDateTime::from(created_after),
            OffsetDateTime::from(used_after),
            client.as_str(),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(member.map(MemberId::new))
    }

    async fn delete_session(&self, session: TokenHash, event: AuditEvent) -> Result<(), sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        sqlx::query!("DELETE FROM session WHERE token_hash = $1", session.0.as_slice())
            .execute(&mut *transaction)
            .await?;
        audit::insert(&mut *transaction, event).await?;
        transaction.commit().await
    }

    async fn insert_app_authorization(
        &self,
        code: TokenHash,
        member: MemberId,
        challenge: CodeChallenge,
        expires_at: SystemTime,
    ) -> Result<(), sqlx::Error> {
        sqlx::query!(
            "INSERT INTO app_authorization (code_hash, member_id, code_challenge, expires_at) VALUES ($1, $2, $3, $4)",
            code.0.as_slice(),
            member.as_uuid(),
            challenge.0.as_slice(),
            OffsetDateTime::from(expires_at),
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn delete_app_authorization(
        &self,
        code: TokenHash,
        now: SystemTime,
    ) -> Result<Option<(MemberId, CodeChallenge)>, sqlx::Error> {
        let now = OffsetDateTime::from(now);
        let mut transaction = self.pool.begin().await?;
        sqlx::query!("DELETE FROM app_authorization WHERE expires_at <= $1", now)
            .execute(&mut *transaction)
            .await?;
        let row = sqlx::query!(
            "DELETE FROM app_authorization WHERE code_hash = $1 RETURNING member_id, code_challenge",
            code.0.as_slice(),
        )
        .fetch_optional(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(row.and_then(|row| {
            Some((
                MemberId::new(row.member_id),
                CodeChallenge(row.code_challenge.try_into().ok()?),
            ))
        }))
    }
}

fn port<T>(result: Result<T, sqlx::Error>) -> Result<T, AppError> {
    result.map_err(|error| to_app_error(&error))
}

impl IdentityStore for PgIdentityStore {
    fn administrator<'a>(&'a self, email: &'a Email) -> PortFuture<'a, MemberId> {
        Box::pin(async move { port(self.find_or_create(email).await) })
    }

    fn replace_credentials(
        &self,
        member: MemberId,
        link: TokenHash,
        expires_at: SystemTime,
        event: AuditEvent,
    ) -> PortFuture<'_, ()> {
        Box::pin(async move { port(self.replace(member, link, expires_at, event).await) })
    }

    fn setup_link_member(&self, link: TokenHash, now: SystemTime) -> PortFuture<'_, Option<MemberId>> {
        Box::pin(async move { port(self.link_member(link, now).await) })
    }

    fn set_password<'a>(&'a self, link: TokenHash, password_hash: &'a str, event: AuditEvent) -> PortFuture<'a, bool> {
        Box::pin(async move { port(self.use_link(link, password_hash, event).await) })
    }

    fn credential<'a>(&'a self, email: &'a Email) -> PortFuture<'a, Option<Credential>> {
        Box::pin(async move { port(self.find_credential(email).await) })
    }

    fn start_session(
        &self,
        member: MemberId,
        session: TokenHash,
        client: Client,
        event: AuditEvent,
    ) -> PortFuture<'_, ()> {
        Box::pin(async move { port(self.insert_session(member, session, client, event).await) })
    }

    fn touch_session(
        &self,
        session: TokenHash,
        client: Client,
        now: SystemTime,
        created_after: SystemTime,
        used_after: SystemTime,
    ) -> PortFuture<'_, Option<MemberId>> {
        Box::pin(async move { port(self.touch(session, client, now, created_after, used_after).await) })
    }

    fn end_session(&self, session: TokenHash, event: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(async move { port(self.delete_session(session, event).await) })
    }

    fn authorize_app(
        &self,
        code: TokenHash,
        member: MemberId,
        challenge: CodeChallenge,
        expires_at: SystemTime,
    ) -> PortFuture<'_, ()> {
        Box::pin(async move { port(self.insert_app_authorization(code, member, challenge, expires_at).await) })
    }

    fn use_app_authorization(
        &self,
        code: TokenHash,
        now: SystemTime,
    ) -> PortFuture<'_, Option<(MemberId, CodeChallenge)>> {
        Box::pin(async move { port(self.delete_app_authorization(code, now).await) })
    }
}

#[cfg(test)]
mod tests;
