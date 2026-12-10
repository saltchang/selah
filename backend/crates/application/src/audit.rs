use domain::audit::AuditEvent;

use crate::error::PortFuture;

/// Writes the activity log. A port that changes data takes the event and writes it in the same transaction; a use
/// case calls `record` for an event that changes nothing else.
pub trait AuditLog: Send + Sync {
    fn record(&self, event: AuditEvent) -> PortFuture<'_, ()>;
}
