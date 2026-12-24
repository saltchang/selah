mod membership;
mod openid;
mod passkey;
mod password;
mod sign_in_link;
mod token;
mod totp;
mod totp_secret;
mod webauthn;

use std::time::SystemTime;

use application::error::{AppError, PortFuture};
use application::identity::provider::SignInAttempt;
use application::identity::{Credential, FirstFactor, IdentityStore, Session, VerificationMethods};
use domain::audit::{AuditAction, AuditEvent};
use domain::identity::{Client, CodeChallenge, Email, MfaPolicy, PENDING_SIGN_IN_LIFETIME, Provider, TokenHash};
use domain::shared::{Actor, MemberId, Role};
use sqlx::PgPool;
use time::OffsetDateTime;

pub use membership::PgMemberStore;
pub use openid::{OpenIdClient, OpenIdSettings};
pub use password::Argon2Hasher;
pub use token::RandomTokens;
pub use totp_secret::{SealedTotpSecrets, TotpKey};
pub use webauthn::WebauthnVerifier;

use crate::audit;
use crate::postgres::port;

pub struct PgIdentityStore {
    pool: PgPool,
    mfa_roles: Vec<String>,
}

impl PgIdentityStore {
    #[must_use]
    pub fn new(pool: PgPool, mfa: MfaPolicy) -> Self {
        let mfa_roles = mfa.roles().iter().map(|role| role.as_str().to_owned()).collect();
        Self { pool, mfa_roles }
    }

    async fn find_or_create(&self, email: &Email) -> Result<Option<MemberId>, sqlx::Error> {
        let member = sqlx::query_scalar!(
            "INSERT INTO member (email, role) VALUES ($1, 'administrator')
             ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email WHERE member.role = 'administrator'
             RETURNING id",
            email.as_str(),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(member.map(MemberId::new))
    }

    async fn pass_first_factor(
        &self,
        member: MemberId,
        token: TokenHash,
        event: AuditEvent,
    ) -> Result<Option<FirstFactor>, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        let next = self.insert_sign_in(&mut transaction, member, token, event).await?;
        transaction.commit().await?;
        Ok(next)
    }

    async fn replace(
        &self,
        member: MemberId,
        link: TokenHash,
        expires_at: SystemTime,
        event: AuditEvent,
    ) -> Result<(), sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        remove_mfa_and_sessions(&mut transaction, member).await?;
        let member = member.as_uuid();
        sqlx::query!("UPDATE member SET password_hash = NULL WHERE id = $1", member)
            .execute(&mut *transaction)
            .await?;
        sqlx::query!("DELETE FROM external_identity WHERE member_id = $1", member)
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
        audit::insert(&mut *transaction, event, None).await?;
        transaction.commit().await
    }

    async fn find_setup_link_member(&self, link: TokenHash, now: SystemTime) -> Result<Option<MemberId>, sqlx::Error> {
        let member = sqlx::query_scalar!(
            "SELECT member_id FROM setup_link WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2",
            link.0.as_slice(),
            OffsetDateTime::from(now),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(member.map(MemberId::new))
    }

    async fn use_setup_link(
        &self,
        link: TokenHash,
        password_hash: &str,
        event: AuditEvent,
    ) -> Result<bool, sqlx::Error> {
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
        audit::insert(&mut *transaction, event, None).await?;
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

    async fn touch(
        &self,
        session: TokenHash,
        client: Client,
        now: SystemTime,
        created_after: SystemTime,
        used_after: SystemTime,
    ) -> Result<Option<Session>, AppError> {
        let row = port(
            sqlx::query!(
                r#"UPDATE session SET last_used_at = $2
             FROM member
             WHERE session.token_hash = $1 AND session.created_at > $3 AND session.last_used_at > $4
               AND session.client = $5 AND session.revoked_at IS NULL AND member.id = session.member_id
             RETURNING member.id, member.role,
                 (member.role = ANY($6)
                  AND NOT EXISTS (SELECT FROM totp WHERE totp.member_id = member.id AND totp.enabled_at IS NOT NULL)
                  AND NOT EXISTS (SELECT FROM passkey WHERE passkey.member_id = member.id)) AS "needs_mfa!""#,
                session.0.as_slice(),
                OffsetDateTime::from(now),
                OffsetDateTime::from(created_after),
                OffsetDateTime::from(used_after),
                client.as_str(),
                &self.mfa_roles,
            )
            .fetch_optional(&self.pool)
            .await,
        )?;
        row.map(|row| {
            let role = Role::parse(&row.role)
                .ok_or_else(|| AppError::Unexpected(format!("member {} has the unknown role {}", row.id, row.role)))?;
            Ok(Session {
                actor: Actor {
                    member: MemberId::new(row.id),
                    role,
                },
                needs_mfa: row.needs_mfa,
            })
        })
        .transpose()
    }

    async fn revoked(&self, session: TokenHash) -> Result<bool, sqlx::Error> {
        sqlx::query_scalar!(
            r#"SELECT EXISTS (SELECT FROM session WHERE token_hash = $1 AND revoked_at IS NOT NULL) AS "revoked!""#,
            session.0.as_slice()
        )
        .fetch_one(&self.pool)
        .await
    }

    async fn delete_session(&self, session: TokenHash, event: AuditEvent) -> Result<(), sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        sqlx::query!("DELETE FROM session WHERE token_hash = $1", session.0.as_slice())
            .execute(&mut *transaction)
            .await?;
        audit::insert(&mut *transaction, event, None).await?;
        transaction.commit().await
    }

    async fn insert_provider_attempt(
        &self,
        browser: TokenHash,
        attempt: SignInAttempt,
        now: SystemTime,
    ) -> Result<(), sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        sqlx::query!(
            "DELETE FROM provider_sign_in_attempt WHERE expires_at <= $1",
            OffsetDateTime::from(now)
        )
        .execute(&mut *transaction)
        .await?;
        sqlx::query!(
            "INSERT INTO provider_sign_in_attempt (browser_hash, provider, state, nonce, verifier, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6)",
            browser.0.as_slice(),
            attempt.provider.as_str(),
            attempt.state,
            attempt.nonce,
            attempt.verifier,
            OffsetDateTime::from(attempt.expires_at),
        )
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await
    }

    async fn delete_provider_attempt(
        &self,
        browser: TokenHash,
        now: SystemTime,
    ) -> Result<Option<SignInAttempt>, sqlx::Error> {
        let row = sqlx::query!(
            "DELETE FROM provider_sign_in_attempt WHERE browser_hash = $1
             RETURNING provider, state, nonce, verifier, expires_at",
            browser.0.as_slice(),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(row
            .filter(|row| row.expires_at > OffsetDateTime::from(now))
            .and_then(|row| {
                Some(SignInAttempt {
                    provider: provider_of(&row.provider)?,
                    state: row.state,
                    nonce: row.nonce,
                    verifier: row.verifier,
                    expires_at: row.expires_at.into(),
                })
            }))
    }

    async fn find_linked(&self, provider: Provider, subject: &str) -> Result<Option<MemberId>, sqlx::Error> {
        let member = sqlx::query_scalar!(
            "SELECT member_id FROM external_identity WHERE provider = $1 AND subject = $2",
            provider.as_str(),
            subject,
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(member.map(MemberId::new))
    }

    async fn insert_link(
        &self,
        member: MemberId,
        provider: Provider,
        subject: &str,
        event: AuditEvent,
    ) -> Result<(), sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        let linked = sqlx::query!(
            "INSERT INTO external_identity (provider, subject, member_id, created_at) VALUES ($1, $2, $3, $4)
             ON CONFLICT (provider, subject) DO NOTHING",
            provider.as_str(),
            subject,
            member.as_uuid(),
            OffsetDateTime::from(event.occurred_at),
        )
        .execute(&mut *transaction)
        .await?;
        if linked.rows_affected() == 1 {
            audit::insert(&mut *transaction, event, None).await?;
        }
        transaction.commit().await
    }

    /// Starts a transaction for a request of the member's `session`. It holds the lock of the member, so a reset of the
    /// member's MFA either ends the session first, or waits and then removes what the transaction stored.
    async fn begin_as(&self, member: MemberId, session: TokenHash) -> Result<sqlx::PgTransaction<'static>, AppError> {
        let mut transaction = port(self.pool.begin().await)?;
        port(lock_member(&mut transaction, member).await)?;
        let is_signed_in = port(has_session(&mut transaction, member, session).await)?;
        is_signed_in.then_some(transaction).ok_or(AppError::Unauthenticated)
    }

    async fn use_app_code(
        &self,
        code: TokenHash,
        challenge: CodeChallenge,
        session: TokenHash,
        now: SystemTime,
    ) -> Result<bool, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        let member = sqlx::query_scalar!(
            "SELECT member_id FROM app_authorization WHERE code_hash = $1",
            code.0.as_slice(),
        )
        .fetch_optional(&mut *transaction)
        .await?;
        let member = member.map(MemberId::new);
        if let Some(member) = member {
            lock_member(&mut transaction, member).await?;
        }
        let authorized = delete_app_authorization(&mut transaction, code, challenge, now).await?;
        // Waiting for a row that another request deletes can deadlock, so this skips it.
        sqlx::query!(
            "DELETE FROM app_authorization WHERE code_hash IN
             (SELECT code_hash FROM app_authorization WHERE expires_at <= $1 FOR UPDATE SKIP LOCKED)",
            OffsetDateTime::from(now),
        )
        .execute(&mut *transaction)
        .await?;
        if let Some(authorized) = &authorized {
            let member = authorized.member;
            let signed_in = AuditEvent {
                member: Some(member),
                action: AuditAction::SignInSucceeded,
                occurred_at: now,
            };
            insert_session(&mut transaction, member, session, Client::App, signed_in).await?;
            sqlx::query!(
                "UPDATE session SET authenticated_at = $2 WHERE token_hash = $1",
                session.0.as_slice(),
                authorized.authenticated_at,
            )
            .execute(&mut *transaction)
            .await?;
        }
        transaction.commit().await?;
        Ok(authorized.is_some())
    }

    async fn find_verification_methods(&self, member: MemberId) -> Result<VerificationMethods, sqlx::Error> {
        let row = sqlx::query!(
            r#"SELECT email, password_hash, role = ANY($2) AS "needs_mfa!",
                   EXISTS (SELECT FROM totp WHERE member_id = $1 AND enabled_at IS NOT NULL) AS "needs_code!",
                   EXISTS (SELECT FROM passkey WHERE member_id = $1) AS "has_passkey!"
               FROM member WHERE id = $1"#,
            member.as_uuid(),
            &self.mfa_roles,
        )
        .fetch_one(&self.pool)
        .await?;
        let only_passkey = row.needs_mfa && row.has_passkey && !row.needs_code;
        Ok(VerificationMethods {
            email: Email::parse(&row.email).map_err(|error| sqlx::Error::Decode(format!("{error:?}").into()))?,
            password_hash: row.password_hash.filter(|_| !only_passkey),
            needs_code: row.needs_code,
            has_passkey: row.has_passkey,
        })
    }

    async fn find_authenticated_at(&self, session: TokenHash) -> Result<Option<SystemTime>, sqlx::Error> {
        let at = sqlx::query_scalar!(
            r#"SELECT COALESCE(authenticated_at, created_at) AS "at!" FROM session
               WHERE token_hash = $1 AND revoked_at IS NULL"#,
            session.0.as_slice(),
        )
        .fetch_optional(&self.pool)
        .await?;
        Ok(at.map(Into::into))
    }

    /// Starts a web session, or stores a pending sign-in when the member enabled TOTP. When the member must have MFA and
    /// only a passkey is one, writes a failed sign-in and returns nothing.
    async fn insert_sign_in(
        &self,
        transaction: &mut sqlx::PgTransaction<'_>,
        member: MemberId,
        token: TokenHash,
        event: AuditEvent,
    ) -> Result<Option<FirstFactor>, sqlx::Error> {
        let needs = sqlx::query!(
            r#"SELECT EXISTS (SELECT FROM totp WHERE member_id = $1 AND enabled_at IS NOT NULL) AS "code!",
                   (role = ANY($2) AND EXISTS (SELECT FROM passkey WHERE member_id = $1)) AS "passkey!"
               FROM member WHERE id = $1"#,
            member.as_uuid(),
            &self.mfa_roles,
        )
        .fetch_one(&mut **transaction)
        .await?;
        if needs.code {
            insert_pending_sign_in(transaction, member, token, event.occurred_at).await?;
            return Ok(Some(FirstFactor::NeedsCode));
        }
        if needs.passkey {
            let failed = AuditEvent {
                action: AuditAction::SignInFailed,
                ..event
            };
            audit::insert(&mut **transaction, failed, None).await?;
            return Ok(None);
        }
        insert_session(transaction, member, token, Client::Web, event).await?;
        Ok(Some(FirstFactor::SignedIn))
    }

    /// Whether the member must have MFA and the transaction leaves them without it. The caller holds the lock of the
    /// member, so two removals at the same time cannot each count what the other one removes.
    async fn lacks_mfa(
        &self,
        transaction: &mut sqlx::PgTransaction<'_>,
        member: MemberId,
    ) -> Result<bool, sqlx::Error> {
        sqlx::query_scalar!(
            r#"SELECT (role = ANY($2)
                   AND NOT EXISTS (SELECT FROM totp WHERE member_id = $1 AND enabled_at IS NOT NULL)
                   AND NOT EXISTS (SELECT FROM passkey WHERE member_id = $1)) AS "lacks_mfa!"
               FROM member WHERE id = $1"#,
            member.as_uuid(),
            &self.mfa_roles,
        )
        .fetch_one(&mut **transaction)
        .await
    }
}

fn provider_of(name: &str) -> Option<Provider> {
    (name == Provider::Google.as_str()).then_some(Provider::Google)
}

/// Removes the member's TOTP, recovery codes, passkeys, sessions and unfinished sign-ins, and tells whether the member
/// exists.
async fn remove_mfa_and_sessions(
    transaction: &mut sqlx::PgTransaction<'_>,
    member: MemberId,
) -> Result<bool, sqlx::Error> {
    let is_found = lock_member(transaction, member).await?;
    totp::remove_totp(transaction, member).await?;
    let member = member.as_uuid();
    // Before the sessions, so this waits for a sign-in with a passkey and then deletes its session.
    sqlx::query!("DELETE FROM passkey WHERE member_id = $1", member)
        .execute(&mut **transaction)
        .await?;
    sqlx::query!("DELETE FROM session WHERE member_id = $1", member)
        .execute(&mut **transaction)
        .await?;
    sqlx::query!("DELETE FROM app_authorization WHERE member_id = $1", member)
        .execute(&mut **transaction)
        .await?;
    Ok(is_found)
}

/// Locks the member until the end of the transaction, and tells whether the member exists. This lock mode lets a
/// sign-in, whose session refers to the member, go on. A transaction that changes the member's MFA takes this lock before
/// any other row of the member; another order can deadlock.
async fn lock_member(transaction: &mut sqlx::PgTransaction<'_>, member: MemberId) -> Result<bool, sqlx::Error> {
    let locked = sqlx::query!(
        "SELECT id FROM member WHERE id = $1 FOR NO KEY UPDATE",
        member.as_uuid()
    )
    .fetch_optional(&mut **transaction)
    .await?;
    Ok(locked.is_some())
}

async fn has_session(
    transaction: &mut sqlx::PgTransaction<'_>,
    member: MemberId,
    session: TokenHash,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT EXISTS (
               SELECT FROM session WHERE token_hash = $1 AND member_id = $2 AND revoked_at IS NULL
           ) AS "signed_in!""#,
        session.0.as_slice(),
        member.as_uuid(),
    )
    .fetch_one(&mut **transaction)
    .await
}

struct AppAuthorization {
    member: MemberId,
    authenticated_at: Option<OffsetDateTime>,
}

/// Removes the code, and returns what it held when it had the challenge and expires after `now`.
async fn delete_app_authorization(
    transaction: &mut sqlx::PgTransaction<'_>,
    code: TokenHash,
    challenge: CodeChallenge,
    now: SystemTime,
) -> Result<Option<AppAuthorization>, sqlx::Error> {
    let row = sqlx::query!(
        "DELETE FROM app_authorization WHERE code_hash = $1
         RETURNING member_id, code_challenge, expires_at, authenticated_at",
        code.0.as_slice(),
    )
    .fetch_optional(&mut **transaction)
    .await?;
    Ok(row
        .filter(|row| row.code_challenge == challenge.0 && row.expires_at > OffsetDateTime::from(now))
        .map(|row| AppAuthorization {
            member: MemberId::new(row.member_id),
            authenticated_at: row.authenticated_at,
        }))
}

/// Gives the member's session the authentication time of the code, unless its own is later.
async fn use_app_reauthentication(
    mut transaction: sqlx::PgTransaction<'_>,
    code: TokenHash,
    challenge: CodeChallenge,
    member: MemberId,
    session: TokenHash,
    event: AuditEvent,
) -> Result<bool, sqlx::Error> {
    let authorized = delete_app_authorization(&mut transaction, code, challenge, event.occurred_at).await?;
    let authorized = authorized.filter(|authorized| authorized.member == member);
    let is_right = authorized.is_some();
    if let Some(authorized) = authorized {
        sqlx::query!(
            "UPDATE session SET authenticated_at = GREATEST(authenticated_at, created_at, $2) WHERE token_hash = $1",
            session.0.as_slice(),
            authorized.authenticated_at,
        )
        .execute(&mut *transaction)
        .await?;
        audit::insert(&mut *transaction, event, None).await?;
    }
    transaction.commit().await?;
    Ok(is_right)
}

/// Records that the member verified their identity in the session at the time of the event, and writes the event.
async fn renew_authentication(
    transaction: &mut sqlx::PgTransaction<'_>,
    session: TokenHash,
    event: AuditEvent,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "UPDATE session SET authenticated_at = $2 WHERE token_hash = $1",
        session.0.as_slice(),
        OffsetDateTime::from(event.occurred_at),
    )
    .execute(&mut **transaction)
    .await?;
    audit::insert(&mut **transaction, event, None).await
}

async fn insert_app_authorization(
    mut transaction: sqlx::PgTransaction<'_>,
    code: TokenHash,
    member: MemberId,
    session: TokenHash,
    challenge: CodeChallenge,
    expires_at: SystemTime,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO app_authorization (code_hash, member_id, code_challenge, expires_at, authenticated_at)
         SELECT $1, $2, $3, $4, COALESCE(authenticated_at, created_at) FROM session WHERE token_hash = $5",
        code.0.as_slice(),
        member.as_uuid(),
        challenge.0.as_slice(),
        OffsetDateTime::from(expires_at),
        session.0.as_slice(),
    )
    .execute(&mut *transaction)
    .await?;
    transaction.commit().await
}

async fn insert_pending_sign_in(
    transaction: &mut sqlx::PgTransaction<'_>,
    member: MemberId,
    token: TokenHash,
    now: SystemTime,
) -> Result<(), sqlx::Error> {
    // Waiting for a row that another request deletes can deadlock, so this skips it.
    sqlx::query!(
        "DELETE FROM pending_sign_in WHERE token_hash IN
         (SELECT token_hash FROM pending_sign_in WHERE created_at <= $1 FOR UPDATE SKIP LOCKED)",
        OffsetDateTime::from(now - PENDING_SIGN_IN_LIFETIME),
    )
    .execute(&mut **transaction)
    .await?;
    sqlx::query!(
        "INSERT INTO pending_sign_in (token_hash, member_id, created_at) VALUES ($1, $2, $3)",
        token.0.as_slice(),
        member.as_uuid(),
        OffsetDateTime::from(now),
    )
    .execute(&mut **transaction)
    .await?;
    Ok(())
}

/// Stores a session of the client created at the time of the event, and writes the event.
async fn insert_session(
    transaction: &mut sqlx::PgTransaction<'_>,
    member: MemberId,
    session: TokenHash,
    client: Client,
    event: AuditEvent,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO session (token_hash, member_id, client, created_at, last_used_at) VALUES ($1, $2, $3, $4, $4)",
        session.0.as_slice(),
        member.as_uuid(),
        client.as_str(),
        OffsetDateTime::from(event.occurred_at),
    )
    .execute(&mut **transaction)
    .await?;
    audit::insert(&mut **transaction, event, None).await
}

impl IdentityStore for PgIdentityStore {
    fn administrator<'a>(&'a self, email: &'a Email) -> PortFuture<'a, MemberId> {
        Box::pin(async move { port(self.find_or_create(email).await)?.ok_or(AppError::Forbidden) })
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
        Box::pin(async move { port(self.find_setup_link_member(link, now).await) })
    }

    fn set_password<'a>(&'a self, link: TokenHash, password_hash: &'a str, event: AuditEvent) -> PortFuture<'a, bool> {
        Box::pin(async move { port(self.use_setup_link(link, password_hash, event).await) })
    }

    fn credential<'a>(&'a self, email: &'a Email) -> PortFuture<'a, Option<Credential>> {
        Box::pin(async move { port(self.find_credential(email).await) })
    }

    fn sign_in(&self, member: MemberId, token: TokenHash, event: AuditEvent) -> PortFuture<'_, FirstFactor> {
        Box::pin(
            async move { port(self.pass_first_factor(member, token, event).await)?.ok_or(AppError::PasskeyRequired) },
        )
    }

    fn touch_session(
        &self,
        session: TokenHash,
        client: Client,
        now: SystemTime,
        created_after: SystemTime,
        used_after: SystemTime,
    ) -> PortFuture<'_, Option<Session>> {
        Box::pin(self.touch(session, client, now, created_after, used_after))
    }

    fn session_revoked(&self, session: TokenHash) -> PortFuture<'_, bool> {
        Box::pin(async move { port(self.revoked(session).await) })
    }

    fn end_session(&self, session: TokenHash, event: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(async move { port(self.delete_session(session, event).await) })
    }

    fn verification_methods(&self, member: MemberId) -> PortFuture<'_, VerificationMethods> {
        Box::pin(async move { port(self.find_verification_methods(member).await) })
    }

    fn authenticated_at(&self, session: TokenHash) -> PortFuture<'_, Option<SystemTime>> {
        Box::pin(async move { port(self.find_authenticated_at(session).await) })
    }

    fn reauthenticate(&self, member: MemberId, session: TokenHash, event: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(async move {
            let mut transaction = self.begin_as(member, session).await?;
            port(renew_authentication(&mut transaction, session, event).await)?;
            port(transaction.commit().await)
        })
    }

    fn reauthenticate_app(
        &self,
        code: TokenHash,
        challenge: CodeChallenge,
        member: MemberId,
        session: TokenHash,
        event: AuditEvent,
    ) -> PortFuture<'_, bool> {
        Box::pin(async move {
            let transaction = self.begin_as(member, session).await?;
            port(use_app_reauthentication(transaction, code, challenge, member, session, event).await)
        })
    }

    fn authorize_app(
        &self,
        code: TokenHash,
        member: MemberId,
        session: TokenHash,
        challenge: CodeChallenge,
        expires_at: SystemTime,
    ) -> PortFuture<'_, ()> {
        Box::pin(async move {
            let transaction = self.begin_as(member, session).await?;
            port(insert_app_authorization(transaction, code, member, session, challenge, expires_at).await)
        })
    }

    fn use_app_authorization(
        &self,
        code: TokenHash,
        challenge: CodeChallenge,
        session: TokenHash,
        now: SystemTime,
    ) -> PortFuture<'_, bool> {
        Box::pin(async move { port(self.use_app_code(code, challenge, session, now).await) })
    }

    fn start_provider_attempt(
        &self,
        browser: TokenHash,
        attempt: SignInAttempt,
        now: SystemTime,
    ) -> PortFuture<'_, ()> {
        Box::pin(async move { port(self.insert_provider_attempt(browser, attempt, now).await) })
    }

    fn take_provider_attempt(&self, browser: TokenHash, now: SystemTime) -> PortFuture<'_, Option<SignInAttempt>> {
        Box::pin(async move { port(self.delete_provider_attempt(browser, now).await) })
    }

    fn linked_member<'a>(&'a self, provider: Provider, subject: &'a str) -> PortFuture<'a, Option<MemberId>> {
        Box::pin(async move { port(self.find_linked(provider, subject).await) })
    }

    fn link<'a>(
        &'a self,
        member: MemberId,
        provider: Provider,
        subject: &'a str,
        event: AuditEvent,
    ) -> PortFuture<'a, ()> {
        Box::pin(async move { port(self.insert_link(member, provider, subject, event).await) })
    }
}

#[cfg(test)]
mod mfa_tests;
#[cfg(test)]
mod tests;
