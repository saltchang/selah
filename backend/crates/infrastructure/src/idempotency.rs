use std::time::{Duration, SystemTime};

use application::error::AppError;
use application::idempotency::IdempotentRequest;
use domain::audit::AuditEvent;
use domain::shared::MemberId;
use sqlx::{PgConnection, PgPool};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::postgres::port;

const LIFETIME: Duration = Duration::from_hours(24);

/// The time at or before which a key was stored that no longer counts at `now`.
pub(crate) fn expired_at(now: SystemTime) -> OffsetDateTime {
    now.checked_sub(LIFETIME).unwrap_or(SystemTime::UNIX_EPOCH).into()
}

/// What a request that creates a music work or a version created. `version` is absent for a music work.
#[derive(Clone, Copy)]
pub(crate) struct Created {
    pub(crate) work: Uuid,
    pub(crate) version: Option<Uuid>,
}

/// What the event's member created with the same request in the last 24 hours. Fails with
/// `AppError::IdempotencyKeyReused` when the member sent the key with other content.
///
/// The caller holds the lock of the transactions that create works and versions until it commits, so two requests with
/// one key never both find nothing.
pub(crate) async fn created_with(
    connection: &mut PgConnection,
    request: &IdempotentRequest,
    event: AuditEvent,
) -> Result<Option<Created>, AppError> {
    let row = sqlx::query!(
        r#"SELECT music_work_id, version_id, coalesce(content_hash = sha256($4), true) AS "is_same!"
           FROM idempotency_key WHERE member_id = $1 AND key = $2 AND created_at > $3"#,
        event.member.map(MemberId::as_uuid),
        request.key.as_str(),
        expired_at(event.occurred_at),
        request.content,
    )
    .fetch_optional(connection)
    .await;
    match port(row)? {
        Some(row) if !row.is_same => Err(AppError::IdempotencyKeyReused),
        row => Ok(row.map(|row| Created {
            work: row.music_work_id,
            version: row.version_id,
        })),
    }
}

/// Stores what the request created. Replaces the member's expired key of the same name.
pub(crate) async fn remember(
    connection: &mut PgConnection,
    request: &IdempotentRequest,
    event: AuditEvent,
    created: Created,
) -> Result<(), AppError> {
    let stored = sqlx::query!(
        "INSERT INTO idempotency_key (member_id, key, music_work_id, version_id, content_hash, created_at)
         VALUES ($1, $2, $3, $4, sha256($5), $6)
         ON CONFLICT (member_id, key) DO UPDATE
             SET music_work_id = EXCLUDED.music_work_id, version_id = EXCLUDED.version_id,
                 content_hash = EXCLUDED.content_hash, created_at = EXCLUDED.created_at",
        event.member.map(MemberId::as_uuid),
        request.key.as_str(),
        created.work,
        created.version,
        request.content,
        OffsetDateTime::from(event.occurred_at),
    )
    .execute(connection)
    .await;
    port(stored).map(|_| ())
}

/// Deletes the keys of every kind of request that no longer count at `now`, and returns how many it deleted.
///
/// # Errors
///
/// Returns `AppError::Unavailable` when PostgreSQL does not answer.
pub async fn delete_expired_keys(pool: &PgPool, now: SystemTime) -> Result<u64, AppError> {
    let deleted = sqlx::query_scalar!(
        r#"WITH library AS (DELETE FROM idempotency_key WHERE created_at <= $1 RETURNING 1),
                person AS (DELETE FROM person_idempotency_key WHERE created_at <= $1 RETURNING 1),
                invitation AS (DELETE FROM invitation_idempotency_key WHERE created_at <= $1 RETURNING 1)
           SELECT (SELECT count(*) FROM library) + (SELECT count(*) FROM person)
                + (SELECT count(*) FROM invitation) AS "deleted!""#,
        expired_at(now),
    )
    .fetch_one(pool)
    .await;
    Ok(port(deleted)?.unsigned_abs())
}

#[cfg(test)]
mod tests;
