use std::time::{Duration, SystemTime};

use application::error::{AppError, PortFuture};
use application::idempotency::IdempotencyKey;
use application::identity::membership::{InvitationClaim, MemberStore, NewInvitation};
use domain::audit::{AuditAction, AuditEvent};
use domain::identity::{DisplayName, Email, Invitation, InvitationStatus, MailStatus, Member, TokenHash};
use domain::shared::{InvitationId, Locale, MemberId, Role};
use sqlx::{PgExecutor, PgPool, PgTransaction};
use time::OffsetDateTime;
use uuid::Uuid;

use super::remove_mfa_and_sessions;
use crate::postgres::{limit, port};
use crate::{audit, job};

const IDEMPOTENCY_KEY_LIFETIME: Duration = Duration::from_hours(24);
/// The advisory lock that orders the transactions that create or accept an invitation, so an email never has two
/// pending invitations, or both a member and a new invitation.
const INVITATION_LOCK: i64 = 2;

pub struct PgMemberStore {
    pool: PgPool,
}

struct MemberRow {
    id: Uuid,
    display_name: Option<String>,
    email: String,
    role: String,
}

struct InvitationRow {
    id: Uuid,
    email: String,
    role: String,
    status: String,
    expires_at: OffsetDateTime,
    mail: String,
}

impl PgMemberStore {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn list_members(&self, after: Option<MemberId>, count: usize) -> Result<Vec<Member>, AppError> {
        let rows = port(
            sqlx::query_as!(
                MemberRow,
                "SELECT id, display_name, email, role FROM member
                 WHERE $1::uuid IS NULL OR id > $1 ORDER BY id LIMIT $2",
                after.map(MemberId::as_uuid),
                limit(count)?,
            )
            .fetch_all(&self.pool)
            .await,
        )?;
        rows.iter().map(member).collect()
    }

    async fn remove_mfa(&self, member: MemberId, event: AuditEvent) -> Result<bool, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        let is_found = remove_mfa_and_sessions(&mut transaction, member).await?;
        commit_change(transaction, is_found, member.as_uuid(), event).await
    }

    async fn list_invitations(&self, after: Option<InvitationId>, count: usize) -> Result<Vec<Invitation>, AppError> {
        let rows = port(
            sqlx::query_as!(
                InvitationRow,
                r#"SELECT id, email, role, status, expires_at,
                       CASE WHEN mail = 'queued' AND NOT EXISTS (
                           SELECT FROM job
                           WHERE job.invitation_id = invitation.id AND job.status = 'pending' AND job.last_error IS NULL
                       ) THEN 'not_sent' ELSE mail END AS "mail!"
                   FROM invitation WHERE $1::uuid IS NULL OR id < $1 ORDER BY id DESC LIMIT $2"#,
                after.map(InvitationId::as_uuid),
                limit(count)?,
            )
            .fetch_all(&self.pool)
            .await,
        )?;
        rows.iter().map(invitation).collect()
    }

    async fn insert(
        &self,
        new: NewInvitation<'_>,
        key: Option<&IdempotencyKey>,
        event: AuditEvent,
    ) -> Result<Invitation, AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        port(lock(&mut transaction).await)?;
        if let Some(existing) = port(created_with(&mut *transaction, key, event).await)? {
            return invitation(&existing);
        }
        if port(has_member(&mut *transaction, new.email).await)? {
            return Err(AppError::Conflict);
        }
        let stored = port(replace_pending(&mut transaction, &new, event).await)?;
        port(remember_key(&mut *transaction, key, stored.id, event).await)?;
        port(delete_old(&mut *transaction, event.occurred_at).await)?;
        port(transaction.commit().await)?;
        invitation(&stored)
    }

    async fn set_revoked(&self, id: InvitationId, event: AuditEvent) -> Result<bool, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        let revoked = sqlx::query!(
            "UPDATE invitation SET status = 'revoked' WHERE id = $1 AND status = 'pending'",
            id.as_uuid(),
        )
        .execute(&mut *transaction)
        .await?;
        commit_change(transaction, revoked.rows_affected() > 0, id.as_uuid(), event).await
    }

    async fn reset(
        &self,
        id: InvitationId,
        expires_at: SystemTime,
        mail: MailStatus,
        event: AuditEvent,
    ) -> Result<bool, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        let renewed = sqlx::query!(
            "UPDATE invitation SET token_hash = NULL, expires_at = $2, mail = $3 WHERE id = $1 AND status = 'pending'",
            id.as_uuid(),
            OffsetDateTime::from(expires_at),
            mail.as_str(),
        )
        .execute(&mut *transaction)
        .await?;
        if renewed.rows_affected() == 1 {
            sqlx::query!("DELETE FROM job WHERE invitation_id = $1", id.as_uuid())
                .execute(&mut *transaction)
                .await?;
            queue_mail(&mut *transaction, id, mail).await?;
        }
        commit_change(transaction, renewed.rows_affected() > 0, id.as_uuid(), event).await
    }

    async fn set_link(&self, id: InvitationId, link: TokenHash, event: AuditEvent) -> Result<bool, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        let replaced = sqlx::query!(
            "UPDATE invitation SET token_hash = $2, mail = 'not_sent'
             WHERE id = $1 AND status = 'pending' AND expires_at > $3",
            id.as_uuid(),
            link.0.as_slice(),
            OffsetDateTime::from(event.occurred_at),
        )
        .execute(&mut *transaction)
        .await?;
        commit_change(transaction, replaced.rows_affected() > 0, id.as_uuid(), event).await
    }

    async fn set_mailed_link(
        &self,
        id: InvitationId,
        link: TokenHash,
        now: SystemTime,
    ) -> Result<Option<(Email, Locale)>, AppError> {
        let row = port(
            sqlx::query!(
                "UPDATE invitation SET token_hash = $2 FROM church_settings
                 WHERE invitation.id = $1 AND status = 'pending' AND mail = 'queued' AND expires_at > $3
                 RETURNING email, default_locale",
                id.as_uuid(),
                link.0.as_slice(),
                OffsetDateTime::from(now),
            )
            .fetch_optional(&self.pool)
            .await,
        )?;
        row.map(|row| {
            let locale = Locale::parse(&row.default_locale);
            Ok((
                email(&row.email)?,
                locale.ok_or_else(|| invalid("default locale", &row.default_locale))?,
            ))
        })
        .transpose()
    }

    async fn set_mailed(&self, id: InvitationId, link: TokenHash) -> Result<(), sqlx::Error> {
        sqlx::query!(
            "UPDATE invitation SET mail = 'sent' WHERE id = $1 AND token_hash = $2 AND mail = 'queued'",
            id.as_uuid(),
            link.0.as_slice(),
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn find_by_link(&self, link: TokenHash) -> Result<Option<Invitation>, AppError> {
        let row = port(
            sqlx::query_as!(
                InvitationRow,
                "SELECT id, email, role, status, expires_at, mail FROM invitation WHERE token_hash = $1",
                link.0.as_slice(),
            )
            .fetch_optional(&self.pool)
            .await,
        )?;
        row.as_ref().map(invitation).transpose()
    }

    async fn insert_member(
        &self,
        claim: InvitationClaim<'_>,
        name: Option<&DisplayName>,
        password_hash: Option<&str>,
        event: AuditEvent,
    ) -> Result<Option<MemberId>, AppError> {
        let (link, email) = match &claim {
            InvitationClaim::Link(link) => (Some(link.0.as_slice()), None),
            InvitationClaim::Email(email) => (None, Some(email.as_str())),
        };
        let mut transaction = port(self.pool.begin().await)?;
        port(lock(&mut transaction).await)?;
        let accepted = port(
            sqlx::query!(
                "UPDATE invitation SET status = 'accepted'
                 WHERE (token_hash = $1 OR email = $2) AND status = 'pending' AND expires_at > $3
                 RETURNING id, email, role",
                link,
                email,
                OffsetDateTime::from(event.occurred_at),
            )
            .fetch_optional(&mut *transaction)
            .await,
        )?;
        let Some(accepted) = accepted else { return Ok(None) };
        let member = port(
            sqlx::query_scalar!(
                "INSERT INTO member (email, role, display_name, password_hash) VALUES ($1, $2, $3, $4)
                 ON CONFLICT (email) DO NOTHING RETURNING id",
                accepted.email,
                accepted.role,
                name.map(DisplayName::as_str),
                password_hash,
            )
            .fetch_optional(&mut *transaction)
            .await,
        )?;
        let member = MemberId::new(member.ok_or(AppError::Conflict)?);
        let event = AuditEvent {
            member: Some(member),
            ..event
        };
        port(audit::insert(&mut *transaction, event, Some(accepted.id)).await)?;
        port(transaction.commit().await)?;
        Ok(Some(member))
    }
}

async fn lock(transaction: &mut PgTransaction<'_>) -> Result<(), sqlx::Error> {
    sqlx::query!("SELECT pg_advisory_xact_lock($1)", INVITATION_LOCK)
        .execute(&mut **transaction)
        .await?;
    Ok(())
}

/// The invitation that the event's member created with the key in the 24 hours before the event.
async fn created_with(
    executor: impl PgExecutor<'_>,
    key: Option<&IdempotencyKey>,
    event: AuditEvent,
) -> Result<Option<InvitationRow>, sqlx::Error> {
    let Some(key) = key else { return Ok(None) };
    let since = event
        .occurred_at
        .checked_sub(IDEMPOTENCY_KEY_LIFETIME)
        .unwrap_or(SystemTime::UNIX_EPOCH);
    sqlx::query_as!(
        InvitationRow,
        "SELECT id, email, role, status, expires_at, mail
         FROM invitation JOIN invitation_idempotency_key ON invitation_id = id
         WHERE member_id = $1 AND key = $2 AND created_at > $3",
        event.member.map(MemberId::as_uuid),
        key.as_str(),
        OffsetDateTime::from(since),
    )
    .fetch_optional(executor)
    .await
}

async fn remember_key(
    executor: impl PgExecutor<'_>,
    key: Option<&IdempotencyKey>,
    invitation: Uuid,
    event: AuditEvent,
) -> Result<(), sqlx::Error> {
    let Some(key) = key else { return Ok(()) };
    sqlx::query!(
        "INSERT INTO invitation_idempotency_key (member_id, key, invitation_id, created_at) VALUES ($1, $2, $3, $4)
         ON CONFLICT (member_id, key) DO UPDATE
             SET invitation_id = EXCLUDED.invitation_id, created_at = EXCLUDED.created_at",
        event.member.map(MemberId::as_uuid),
        key.as_str(),
        invitation,
        OffsetDateTime::from(event.occurred_at),
    )
    .execute(executor)
    .await?;
    Ok(())
}

async fn has_member(executor: impl PgExecutor<'_>, email: &Email) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT EXISTS (SELECT FROM member WHERE email = $1) AS "exists!""#,
        email.as_str()
    )
    .fetch_one(executor)
    .await
}

/// Deletes the invitations whose retention ended (docs/architecture/security.md#個人資料).
// shortcut: deletes them here instead of in a cleanup job; move it to that job when selah has one.
async fn delete_old(executor: impl PgExecutor<'_>, now: SystemTime) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "DELETE FROM invitation WHERE expires_at < $1::timestamptz - interval '30 days'",
        OffsetDateTime::from(now),
    )
    .execute(executor)
    .await?;
    Ok(())
}

/// Revokes the email's pending invitation, stores the new one and queues its mail.
async fn replace_pending(
    transaction: &mut PgTransaction<'_>,
    new: &NewInvitation<'_>,
    event: AuditEvent,
) -> Result<InvitationRow, sqlx::Error> {
    let revoked = sqlx::query_scalar!(
        "UPDATE invitation SET status = 'revoked' WHERE email = $1 AND status = 'pending' RETURNING id",
        new.email.as_str(),
    )
    .fetch_optional(&mut **transaction)
    .await?;
    if let Some(revoked) = revoked {
        let event = AuditEvent {
            action: AuditAction::InvitationRevoked,
            ..event
        };
        audit::insert(&mut **transaction, event, Some(revoked)).await?;
    }
    let stored = sqlx::query_as!(
        InvitationRow,
        "INSERT INTO invitation (email, role, expires_at, mail) VALUES ($1, $2, $3, $4)
         RETURNING id, email, role, status, expires_at, mail",
        new.email.as_str(),
        new.role.as_str(),
        OffsetDateTime::from(new.expires_at),
        new.mail.as_str(),
    )
    .fetch_one(&mut **transaction)
    .await?;
    queue_mail(&mut **transaction, InvitationId::new(stored.id), new.mail).await?;
    audit::insert(&mut **transaction, event, Some(stored.id)).await?;
    Ok(stored)
}

async fn queue_mail(executor: impl PgExecutor<'_>, id: InvitationId, mail: MailStatus) -> Result<(), sqlx::Error> {
    if mail == MailStatus::Queued {
        job::queue_invitation(executor, id).await?;
    }
    Ok(())
}

/// Writes the event and commits when the change found its target, and tells whether it did.
async fn commit_change(
    mut transaction: PgTransaction<'_>,
    is_found: bool,
    target: Uuid,
    event: AuditEvent,
) -> Result<bool, sqlx::Error> {
    if !is_found {
        return Ok(false);
    }
    audit::insert(&mut *transaction, event, Some(target)).await?;
    transaction.commit().await?;
    Ok(true)
}

fn invalid(what: &str, value: &str) -> AppError {
    AppError::Unexpected(format!("the database holds an invalid {what}: {value}"))
}

fn email(raw: &str) -> Result<Email, AppError> {
    Email::parse(raw).map_err(|_| invalid("email", raw))
}

fn role(raw: &str) -> Result<Role, AppError> {
    Role::parse(raw).ok_or_else(|| invalid("role", raw))
}

fn member(row: &MemberRow) -> Result<Member, AppError> {
    let name = row.display_name.as_deref().map(DisplayName::parse).transpose();
    Ok(Member {
        id: MemberId::new(row.id),
        display_name: name.map_err(|_| invalid("display name of the member", &row.id.to_string()))?,
        email: Some(email(&row.email)?),
        role: role(&row.role)?,
    })
}

fn invitation(row: &InvitationRow) -> Result<Invitation, AppError> {
    Ok(Invitation {
        id: InvitationId::new(row.id),
        email: email(&row.email)?,
        role: role(&row.role)?,
        status: InvitationStatus::parse(&row.status).ok_or_else(|| invalid("invitation status", &row.status))?,
        expires_at: row.expires_at.into(),
        mail: MailStatus::parse(&row.mail).ok_or_else(|| invalid("mail status", &row.mail))?,
    })
}

impl MemberStore for PgMemberStore {
    fn members(&self, after: Option<MemberId>, count: usize) -> PortFuture<'_, Vec<Member>> {
        Box::pin(self.list_members(after, count))
    }

    fn reset_mfa(&self, member: MemberId, event: AuditEvent) -> PortFuture<'_, bool> {
        Box::pin(async move { port(self.remove_mfa(member, event).await) })
    }

    fn invitations(&self, after: Option<InvitationId>, count: usize) -> PortFuture<'_, Vec<Invitation>> {
        Box::pin(self.list_invitations(after, count))
    }

    fn invite<'a>(
        &'a self,
        invitation: NewInvitation<'a>,
        key: Option<&'a IdempotencyKey>,
        event: AuditEvent,
    ) -> PortFuture<'a, Invitation> {
        Box::pin(self.insert(invitation, key, event))
    }

    fn revoke(&self, id: InvitationId, event: AuditEvent) -> PortFuture<'_, bool> {
        Box::pin(async move { port(self.set_revoked(id, event).await) })
    }

    fn renew(
        &self,
        id: InvitationId,
        expires_at: SystemTime,
        mail: MailStatus,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        Box::pin(async move { port(self.reset(id, expires_at, mail, event).await) })
    }

    fn replace_link(&self, id: InvitationId, link: TokenHash, event: AuditEvent) -> PortFuture<'_, bool> {
        Box::pin(async move { port(self.set_link(id, link, event).await) })
    }

    fn prepare_mail(
        &self,
        id: InvitationId,
        link: TokenHash,
        now: SystemTime,
    ) -> PortFuture<'_, Option<(Email, Locale)>> {
        Box::pin(self.set_mailed_link(id, link, now))
    }

    fn mark_mailed(&self, id: InvitationId, link: TokenHash) -> PortFuture<'_, ()> {
        Box::pin(async move { port(self.set_mailed(id, link).await) })
    }

    fn invitation_of(&self, link: TokenHash) -> PortFuture<'_, Option<Invitation>> {
        Box::pin(self.find_by_link(link))
    }

    fn accept<'a>(
        &'a self,
        claim: InvitationClaim<'a>,
        name: Option<&'a DisplayName>,
        password_hash: Option<&'a str>,
        event: AuditEvent,
    ) -> PortFuture<'a, Option<MemberId>> {
        Box::pin(self.insert_member(claim, name, password_hash, event))
    }
}

#[cfg(test)]
mod tests;
