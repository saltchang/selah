use application::audit::AuditLog;
use application::error::PortFuture;
use domain::audit::{AuditAction, AuditEvent};
use sqlx::{PgExecutor, PgPool};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::postgres::to_app_error;

/// Writes one record of the activity log, with the resource it changed as its target. A store passes its transaction,
/// so the record commits with the change.
pub(crate) async fn insert(
    executor: impl PgExecutor<'_>,
    event: AuditEvent,
    target: Option<Uuid>,
) -> Result<(), sqlx::Error> {
    let (old_number, new_number) = match event.action {
        AuditAction::VersionUpdated {
            renumbered: Some((old, new)),
        } => (Some(i64::from(old)), Some(i64::from(new))),
        _ => (None, None),
    };
    let (role, person) = match event.action {
        AuditAction::CreditAdded { role, person } | AuditAction::CreditRemoved { role, person } => {
            (Some(role), Some(person.as_uuid()))
        }
        _ => (None, None),
    };
    sqlx::query!(
        "INSERT INTO audit_event (member_id, action, occurred_at, target_id, detail)
         VALUES ($1, $2, $3, $4, CASE
             WHEN $5::bigint IS NOT NULL
                 THEN jsonb_build_object('catalog_number', jsonb_build_object('old', $5::bigint, 'new', $6::bigint))
             WHEN $7::text IS NOT NULL THEN jsonb_build_object('role', $7::text, 'person_id', $8::uuid) END)",
        event.member.map(domain::shared::MemberId::as_uuid),
        event.action.as_str(),
        OffsetDateTime::from(event.occurred_at),
        target,
        old_number,
        new_number,
        role,
        person,
    )
    .execute(executor)
    .await?;
    Ok(())
}

/// Writes one record like `insert`, with `value` as its detail `name`: what the change added to or removed from the
/// target.
pub(crate) async fn insert_with_detail(
    executor: impl PgExecutor<'_>,
    event: AuditEvent,
    target: Uuid,
    (name, value): (&str, &str),
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO audit_event (member_id, action, occurred_at, target_id, detail)
         VALUES ($1, $2, $3, $4, jsonb_build_object($5::text, $6::text))",
        event.member.map(domain::shared::MemberId::as_uuid),
        event.action.as_str(),
        OffsetDateTime::from(event.occurred_at),
        target,
        name,
        value,
    )
    .execute(executor)
    .await?;
    Ok(())
}

pub struct PgAuditLog {
    pool: PgPool,
}

impl PgAuditLog {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

impl AuditLog for PgAuditLog {
    fn record(&self, event: AuditEvent) -> PortFuture<'_, ()> {
        Box::pin(async move {
            insert(&self.pool, event, None)
                .await
                .map_err(|error| to_app_error(&error))
        })
    }
}

#[cfg(test)]
mod tests;
