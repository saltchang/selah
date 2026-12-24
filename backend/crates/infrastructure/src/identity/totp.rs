use std::time::SystemTime;

use application::error::{AppError, PortFuture};
use application::identity::{Proof, TotpStatus, TotpStore};
use domain::audit::AuditEvent;
use domain::identity::{Client, Email, TokenHash};
use domain::shared::MemberId;
use sqlx::PgTransaction;
use time::OffsetDateTime;

use super::{PgIdentityStore, insert_session, lock_member, renew_authentication};
use crate::audit;
use crate::postgres::port;

enum Disabling {
    Disabled,
    /// The proof is wrong or used.
    Refused,
    LastMfa,
}

impl PgIdentityStore {
    async fn totp_status(&self, member: MemberId) -> Result<TotpStatus, sqlx::Error> {
        let codes = sqlx::query_scalar!(
            r#"SELECT (SELECT count(*) FROM recovery_code WHERE member_id = $1) AS "codes!"
               FROM totp WHERE member_id = $1 AND enabled_at IS NOT NULL"#,
            member.as_uuid(),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(TotpStatus {
            enabled: codes.is_some(),
            recovery_codes_left: count(codes.unwrap_or_default()),
        })
    }

    async fn find_secret(&self, member: MemberId, enabled: bool) -> Result<Option<Vec<u8>>, sqlx::Error> {
        sqlx::query_scalar!(
            "SELECT sealed_secret FROM totp WHERE member_id = $1 AND (enabled_at IS NOT NULL) = $2",
            member.as_uuid(),
            enabled,
        )
        .fetch_optional(&self.pool)
        .await
    }

    async fn delete_totp(&self, member: MemberId, proof: Proof, event: AuditEvent) -> Result<Disabling, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        if !use_proof(&mut transaction, member, proof).await? {
            return Ok(Disabling::Refused);
        }
        remove_totp(&mut transaction, member).await?;
        if self.lacks_mfa(&mut transaction, member).await? {
            return Ok(Disabling::LastMfa);
        }
        audit::insert(&mut *transaction, event, None).await?;
        transaction.commit().await?;
        Ok(Disabling::Disabled)
    }

    async fn update_recovery_codes(
        &self,
        member: MemberId,
        proof: Proof,
        recovery_codes: Vec<TokenHash>,
        event: AuditEvent,
    ) -> Result<bool, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        if !use_proof(&mut transaction, member, proof).await? {
            return Ok(false);
        }
        sqlx::query!("DELETE FROM recovery_code WHERE member_id = $1", member.as_uuid())
            .execute(&mut *transaction)
            .await?;
        insert_recovery_codes(&mut transaction, member, recovery_codes).await?;
        audit::insert(&mut *transaction, event, None).await?;
        transaction.commit().await?;
        Ok(true)
    }

    async fn find_pending_member(
        &self,
        pending: TokenHash,
        created_after: SystemTime,
    ) -> Result<Option<MemberId>, sqlx::Error> {
        let member = sqlx::query_scalar!(
            "SELECT member_id FROM pending_sign_in WHERE token_hash = $1 AND created_at > $2",
            pending.0.as_slice(),
            OffsetDateTime::from(created_after),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(member.map(MemberId::new))
    }

    async fn use_pending(
        &self,
        pending: TokenHash,
        proof: Proof,
        session: TokenHash,
        event: AuditEvent,
    ) -> Result<Option<u32>, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        let member = sqlx::query_scalar!(
            "SELECT member_id FROM pending_sign_in WHERE token_hash = $1",
            pending.0.as_slice(),
        )
        .fetch_optional(&mut *transaction)
        .await?;
        let Some(member) = member.map(MemberId::new) else {
            return Ok(None);
        };
        if !use_proof(&mut transaction, member, proof).await? {
            return Ok(None);
        }
        let used = sqlx::query!(
            "DELETE FROM pending_sign_in WHERE token_hash = $1",
            pending.0.as_slice()
        )
        .execute(&mut *transaction)
        .await?;
        if used.rows_affected() == 0 {
            return Ok(None);
        }
        insert_session(&mut transaction, member, session, Client::Web, event).await?;
        let left = sqlx::query_scalar!(
            r#"SELECT count(*) AS "left!" FROM recovery_code WHERE member_id = $1"#,
            member.as_uuid(),
        )
        .fetch_one(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(Some(count(left)))
    }
}

async fn insert_secret(
    mut transaction: PgTransaction<'_>,
    member: MemberId,
    sealed: Vec<u8>,
) -> Result<Option<Email>, sqlx::Error> {
    let email = sqlx::query_scalar!(
        r#"INSERT INTO totp (member_id, sealed_secret) VALUES ($1, $2)
           ON CONFLICT (member_id) DO UPDATE SET sealed_secret = EXCLUDED.sealed_secret
               WHERE totp.enabled_at IS NULL
           RETURNING (SELECT email FROM member WHERE id = $1) AS "email!""#,
        member.as_uuid(),
        sealed,
    )
    .fetch_optional(&mut *transaction)
    .await?;
    transaction.commit().await?;
    email
        .map(|email| Email::parse(&email).map_err(|error| sqlx::Error::Decode(format!("{error:?}").into())))
        .transpose()
}

async fn enable_secret(
    mut transaction: PgTransaction<'_>,
    member: MemberId,
    sealed: Vec<u8>,
    time_step: i64,
    recovery_codes: Vec<TokenHash>,
    event: AuditEvent,
) -> Result<bool, sqlx::Error> {
    let enabled = sqlx::query!(
        "UPDATE totp SET enabled_at = $2, last_time_step = $3
         WHERE member_id = $1 AND enabled_at IS NULL AND sealed_secret = $4",
        member.as_uuid(),
        OffsetDateTime::from(event.occurred_at),
        time_step,
        sealed,
    )
    .execute(&mut *transaction)
    .await?;
    if enabled.rows_affected() == 0 {
        return Ok(false);
    }
    insert_recovery_codes(&mut transaction, member, recovery_codes).await?;
    audit::insert(&mut *transaction, event, None).await?;
    transaction.commit().await?;
    Ok(true)
}

/// Uses the proof up. The lock of the member makes a second request of the member wait, and then find nothing when it has
/// the same proof.
async fn use_proof(transaction: &mut PgTransaction<'_>, member: MemberId, proof: Proof) -> Result<bool, sqlx::Error> {
    lock_member(transaction, member).await?;
    let used = match proof {
        Proof::TimeStep(time_step) => {
            sqlx::query!(
                "UPDATE totp SET last_time_step = $2
                 WHERE member_id = $1 AND enabled_at IS NOT NULL AND last_time_step < $2",
                member.as_uuid(),
                time_step,
            )
            .execute(&mut **transaction)
            .await?
        }
        Proof::RecoveryCode(code) => {
            sqlx::query!(
                "DELETE FROM recovery_code WHERE member_id = $1 AND code_hash = $2",
                member.as_uuid(),
                code.0.as_slice(),
            )
            .execute(&mut **transaction)
            .await?
        }
    };
    Ok(used.rows_affected() == 1)
}

/// Removes the member's secret, with its recovery codes, and pending sign-ins.
pub(super) async fn remove_totp(transaction: &mut PgTransaction<'_>, member: MemberId) -> Result<(), sqlx::Error> {
    sqlx::query!("DELETE FROM totp WHERE member_id = $1", member.as_uuid())
        .execute(&mut **transaction)
        .await?;
    sqlx::query!("DELETE FROM pending_sign_in WHERE member_id = $1", member.as_uuid())
        .execute(&mut **transaction)
        .await?;
    Ok(())
}

async fn renew_with_proof(
    mut transaction: PgTransaction<'_>,
    member: MemberId,
    session: TokenHash,
    proof: Proof,
    event: AuditEvent,
) -> Result<bool, sqlx::Error> {
    if !use_proof(&mut transaction, member, proof).await? {
        return Ok(false);
    }
    renew_authentication(&mut transaction, session, event).await?;
    transaction.commit().await?;
    Ok(true)
}

async fn insert_recovery_codes(
    transaction: &mut PgTransaction<'_>,
    member: MemberId,
    codes: Vec<TokenHash>,
) -> Result<(), sqlx::Error> {
    let hashes: Vec<Vec<u8>> = codes.into_iter().map(|code| code.0.to_vec()).collect();
    sqlx::query!(
        "INSERT INTO recovery_code (member_id, code_hash) SELECT $1, unnest($2::bytea[])",
        member.as_uuid(),
        &hashes,
    )
    .execute(&mut **transaction)
    .await?;
    Ok(())
}

fn count(rows: i64) -> u32 {
    u32::try_from(rows).unwrap_or(u32::MAX)
}

impl TotpStore for PgIdentityStore {
    fn status(&self, member: MemberId) -> PortFuture<'_, TotpStatus> {
        Box::pin(async move { port(self.totp_status(member).await) })
    }

    fn enrol(&self, member: MemberId, session: TokenHash, sealed: Vec<u8>) -> PortFuture<'_, Option<Email>> {
        Box::pin(async move {
            let transaction = self.begin_as(member, session).await?;
            port(insert_secret(transaction, member, sealed).await)
        })
    }

    fn sealed_secret(&self, member: MemberId, enabled: bool) -> PortFuture<'_, Option<Vec<u8>>> {
        Box::pin(async move { port(self.find_secret(member, enabled).await) })
    }

    fn enable(
        &self,
        member: MemberId,
        session: TokenHash,
        sealed: Vec<u8>,
        time_step: i64,
        recovery_codes: Vec<TokenHash>,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        Box::pin(async move {
            let transaction = self.begin_as(member, session).await?;
            port(enable_secret(transaction, member, sealed, time_step, recovery_codes, event).await)
        })
    }

    fn disable(&self, member: MemberId, proof: Proof, event: AuditEvent) -> PortFuture<'_, bool> {
        Box::pin(async move {
            match port(self.delete_totp(member, proof, event).await)? {
                Disabling::Disabled => Ok(true),
                Disabling::Refused => Ok(false),
                Disabling::LastMfa => Err(AppError::LastMfa),
            }
        })
    }

    fn replace_recovery_codes(
        &self,
        member: MemberId,
        proof: Proof,
        recovery_codes: Vec<TokenHash>,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        Box::pin(async move { port(self.update_recovery_codes(member, proof, recovery_codes, event).await) })
    }

    fn pending_member(&self, pending: TokenHash, created_after: SystemTime) -> PortFuture<'_, Option<MemberId>> {
        Box::pin(async move { port(self.find_pending_member(pending, created_after).await) })
    }

    fn finish_sign_in(
        &self,
        pending: TokenHash,
        proof: Proof,
        session: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, Option<u32>> {
        Box::pin(async move { port(self.use_pending(pending, proof, session, event).await) })
    }

    fn reauthenticate_with_code(
        &self,
        member: MemberId,
        session: TokenHash,
        proof: Proof,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        Box::pin(async move {
            let transaction = self.begin_as(member, session).await?;
            port(renew_with_proof(transaction, member, session, proof, event).await)
        })
    }
}

#[cfg(test)]
mod tests;
