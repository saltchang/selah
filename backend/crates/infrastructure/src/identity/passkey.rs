use std::time::SystemTime;

use application::error::PortFuture;
use application::identity::passkey::{
    OtherSignIns, PasskeyAttempt, PasskeyCredential, PasskeyPurpose, PasskeyStore, Removal, StoredPasskey,
};
use domain::audit::AuditEvent;
use domain::identity::{Client, Email, Passkey, PasskeyName, TokenHash};
use domain::shared::{MemberId, PasskeyId};
use sqlx::PgTransaction;
use time::OffsetDateTime;

use super::{PgIdentityStore, insert_session, lock_member, renew_authentication};
use crate::audit;
use crate::postgres::port;

impl PgIdentityStore {
    async fn list_passkeys(&self, member: MemberId) -> Result<Vec<Passkey>, sqlx::Error> {
        let rows = sqlx::query!(
            "SELECT id, name, created_at, last_used_at FROM passkey WHERE member_id = $1 ORDER BY created_at, id",
            member.as_uuid(),
        )
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter()
            .map(|row| {
                Ok(Passkey {
                    id: PasskeyId::new(row.id),
                    name: name_of(&row.name)?,
                    created_at: row.created_at.into(),
                    last_used_at: row.last_used_at.map(Into::into),
                })
            })
            .collect()
    }

    async fn find_registered(&self, member: MemberId) -> Result<(Email, Vec<Vec<u8>>), sqlx::Error> {
        let row = sqlx::query!(
            r#"SELECT email, ARRAY(SELECT credential_id FROM passkey WHERE member_id = $1) AS "credential_ids!"
               FROM member WHERE id = $1"#,
            member.as_uuid(),
        )
        .fetch_one(&self.pool)
        .await?;
        Ok((Email::parse(&row.email).map_err(invalid)?, row.credential_ids))
    }

    async fn insert_passkey_attempt(
        &self,
        browser: TokenHash,
        attempt: PasskeyAttempt,
        now: SystemTime,
    ) -> Result<(), sqlx::Error> {
        let (member, name) = match attempt.purpose {
            PasskeyPurpose::Registration { member, name } => (Some(member.as_uuid()), Some(name)),
            PasskeyPurpose::Reauthentication { member } => (Some(member.as_uuid()), None),
            PasskeyPurpose::SignIn => (None, None),
        };
        let mut transaction = self.pool.begin().await?;
        // Waiting for a row that another request deletes can deadlock, so this skips it.
        sqlx::query!(
            "DELETE FROM passkey_attempt WHERE browser_hash IN
             (SELECT browser_hash FROM passkey_attempt WHERE expires_at <= $1 FOR UPDATE SKIP LOCKED)",
            OffsetDateTime::from(now),
        )
        .execute(&mut *transaction)
        .await?;
        sqlx::query!(
            "INSERT INTO passkey_attempt (browser_hash, member_id, name, state, expires_at)
             VALUES ($1, $2, $3, $4, $5)",
            browser.0.as_slice(),
            member,
            name.as_ref().map(PasskeyName::as_str),
            attempt.state,
            OffsetDateTime::from(attempt.expires_at),
        )
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await
    }

    async fn delete_passkey_attempt(
        &self,
        browser: TokenHash,
        now: SystemTime,
    ) -> Result<Option<PasskeyAttempt>, sqlx::Error> {
        let row = sqlx::query!(
            "DELETE FROM passkey_attempt WHERE browser_hash = $1 RETURNING member_id, name, state, expires_at",
            browser.0.as_slice(),
        )
        .fetch_optional(&self.pool)
        .await?;
        let Some(row) = row.filter(|row| row.expires_at > OffsetDateTime::from(now)) else {
            return Ok(None);
        };
        let purpose = match (row.member_id.map(MemberId::new), row.name) {
            (Some(member), Some(name)) => PasskeyPurpose::Registration {
                member,
                name: name_of(&name)?,
            },
            (Some(member), None) => PasskeyPurpose::Reauthentication { member },
            (None, _) => PasskeyPurpose::SignIn,
        };
        Ok(Some(PasskeyAttempt {
            purpose,
            state: row.state,
            expires_at: row.expires_at.into(),
        }))
    }

    async fn find_passkey(&self, credential_id: &[u8]) -> Result<Option<StoredPasskey>, sqlx::Error> {
        let row = sqlx::query!(
            "SELECT id, member_id, credential_id, public_key, uses FROM passkey WHERE credential_id = $1",
            credential_id,
        )
        .fetch_optional(&self.pool)
        .await?;
        row.map(|row| {
            Ok(StoredPasskey {
                id: PasskeyId::new(row.id),
                member: MemberId::new(row.member_id),
                credential: PasskeyCredential {
                    id: row.credential_id,
                    public_key: row.public_key,
                    uses: u32::try_from(row.uses).map_err(invalid)?,
                },
            })
        })
        .transpose()
    }

    async fn use_passkey(
        &self,
        passkey: PasskeyId,
        uses: u32,
        session: TokenHash,
        event: AuditEvent,
    ) -> Result<bool, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        let Some(member) = count_use(&mut transaction, passkey, uses, event).await? else {
            return Ok(false);
        };
        insert_session(&mut transaction, member, session, Client::Web, event).await?;
        transaction.commit().await?;
        Ok(true)
    }

    /// The lock of the member makes a second removal wait, and then count the passkeys that the first one left.
    async fn delete_passkey(
        &self,
        member: MemberId,
        passkey: PasskeyId,
        others: OtherSignIns,
        event: AuditEvent,
    ) -> Result<Removal, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        lock_member(&mut transaction, member).await?;
        let deleted = sqlx::query!(
            "DELETE FROM passkey WHERE id = $1 AND member_id = $2",
            passkey.as_uuid(),
            member.as_uuid(),
        )
        .execute(&mut *transaction)
        .await?;
        if deleted.rows_affected() == 0 {
            return Ok(Removal::Unknown);
        }
        let can_sign_in = sqlx::query_scalar!(
            r#"SELECT (
                   $2
                   OR EXISTS (SELECT FROM member WHERE id = $1 AND password_hash IS NOT NULL)
                   OR EXISTS (SELECT FROM passkey WHERE member_id = $1)
                   OR ($3 AND EXISTS (SELECT FROM external_identity WHERE member_id = $1 AND provider = 'google'))
               ) AS "can_sign_in!""#,
            member.as_uuid(),
            others.sign_in_link,
            others.google,
        )
        .fetch_one(&mut *transaction)
        .await?;
        if !can_sign_in {
            return Ok(Removal::LastSignIn);
        }
        if self.lacks_mfa(&mut transaction, member).await? {
            return Ok(Removal::LastMfa);
        }
        audit::insert(&mut *transaction, event, None).await?;
        transaction.commit().await?;
        Ok(Removal::Removed)
    }
}

/// Stores the number of uses and the time of the event, and returns the member of the passkey.
async fn count_use(
    transaction: &mut PgTransaction<'_>,
    passkey: PasskeyId,
    uses: u32,
    event: AuditEvent,
) -> Result<Option<MemberId>, sqlx::Error> {
    // Of two uses at the same time, the one with the lower count can come last.
    let member = sqlx::query_scalar!(
        "UPDATE passkey SET uses = GREATEST(uses, $2), last_used_at = $3 WHERE id = $1 RETURNING member_id",
        passkey.as_uuid(),
        i64::from(uses),
        OffsetDateTime::from(event.occurred_at),
    )
    .fetch_optional(&mut **transaction)
    .await?;
    Ok(member.map(MemberId::new))
}

async fn renew_with_passkey(
    mut transaction: PgTransaction<'_>,
    member: MemberId,
    passkey: PasskeyId,
    uses: u32,
    session: TokenHash,
    event: AuditEvent,
) -> Result<bool, sqlx::Error> {
    if count_use(&mut transaction, passkey, uses, event).await? != Some(member) {
        return Ok(false);
    }
    renew_authentication(&mut transaction, session, event).await?;
    transaction.commit().await?;
    Ok(true)
}

async fn insert_passkey(
    mut transaction: PgTransaction<'_>,
    member: MemberId,
    name: PasskeyName,
    credential: PasskeyCredential,
    event: AuditEvent,
) -> Result<bool, sqlx::Error> {
    let inserted = sqlx::query!(
        "INSERT INTO passkey (member_id, credential_id, public_key, uses, name, created_at)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (credential_id) DO NOTHING",
        member.as_uuid(),
        credential.id,
        credential.public_key,
        i64::from(credential.uses),
        name.as_str(),
        OffsetDateTime::from(event.occurred_at),
    )
    .execute(&mut *transaction)
    .await?;
    if inserted.rows_affected() == 0 {
        return Ok(false);
    }
    audit::insert(&mut *transaction, event, None).await?;
    transaction.commit().await?;
    Ok(true)
}

fn name_of(raw: &str) -> Result<PasskeyName, sqlx::Error> {
    PasskeyName::parse(raw).map_err(invalid)
}

fn invalid(error: impl std::fmt::Debug) -> sqlx::Error {
    sqlx::Error::Decode(format!("{error:?}").into())
}

impl PasskeyStore for PgIdentityStore {
    fn passkeys(&self, member: MemberId) -> PortFuture<'_, Vec<Passkey>> {
        Box::pin(async move { port(self.list_passkeys(member).await) })
    }

    fn registered(&self, member: MemberId) -> PortFuture<'_, (Email, Vec<Vec<u8>>)> {
        Box::pin(async move { port(self.find_registered(member).await) })
    }

    fn start_attempt(&self, browser: TokenHash, attempt: PasskeyAttempt, now: SystemTime) -> PortFuture<'_, ()> {
        Box::pin(async move { port(self.insert_passkey_attempt(browser, attempt, now).await) })
    }

    fn take_attempt(&self, browser: TokenHash, now: SystemTime) -> PortFuture<'_, Option<PasskeyAttempt>> {
        Box::pin(async move { port(self.delete_passkey_attempt(browser, now).await) })
    }

    fn register(
        &self,
        member: MemberId,
        session: TokenHash,
        name: PasskeyName,
        credential: PasskeyCredential,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        Box::pin(async move {
            let transaction = self.begin_as(member, session).await?;
            port(insert_passkey(transaction, member, name, credential, event).await)
        })
    }

    fn find<'a>(&'a self, credential_id: &'a [u8]) -> PortFuture<'a, Option<StoredPasskey>> {
        Box::pin(async move { port(self.find_passkey(credential_id).await) })
    }

    fn sign_in(&self, passkey: PasskeyId, uses: u32, session: TokenHash, event: AuditEvent) -> PortFuture<'_, bool> {
        Box::pin(async move { port(self.use_passkey(passkey, uses, session, event).await) })
    }

    fn reauthenticate_with_passkey(
        &self,
        member: MemberId,
        passkey: PasskeyId,
        uses: u32,
        session: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        Box::pin(async move {
            let transaction = self.begin_as(member, session).await?;
            port(renew_with_passkey(transaction, member, passkey, uses, session, event).await)
        })
    }

    fn remove(
        &self,
        member: MemberId,
        passkey: PasskeyId,
        others: OtherSignIns,
        event: AuditEvent,
    ) -> PortFuture<'_, Removal> {
        Box::pin(async move { port(self.delete_passkey(member, passkey, others, event).await) })
    }
}

#[cfg(test)]
mod tests;
