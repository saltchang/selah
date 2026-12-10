use application::audit::AuditLog;
use application::error::PortFuture;
use domain::audit::AuditEvent;
use sqlx::{PgExecutor, PgPool};
use time::OffsetDateTime;

use crate::postgres::to_app_error;

/// Writes one record of the activity log. A store passes its transaction, so the record commits with the change.
pub(crate) async fn insert(executor: impl PgExecutor<'_>, event: AuditEvent) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "INSERT INTO audit_event (member_id, action, occurred_at) VALUES ($1, $2, $3)",
        event.member.map(domain::shared::MemberId::as_uuid),
        event.action.as_str(),
        OffsetDateTime::from(event.occurred_at),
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
        Box::pin(async move { insert(&self.pool, event).await.map_err(|error| to_app_error(&error)) })
    }
}

#[cfg(test)]
mod tests;
