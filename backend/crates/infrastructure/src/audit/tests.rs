use std::time::SystemTime;

use domain::audit::AuditAction;
use sqlx::PgPool;

use super::*;

#[sqlx::test]
async fn records_an_event_without_a_member(pool: PgPool) {
    let event = AuditEvent {
        member: None,
        action: AuditAction::SignInFailed,
        occurred_at: SystemTime::UNIX_EPOCH,
    };
    PgAuditLog::new(pool.clone()).record(event).await.unwrap();
    let row = sqlx::query!("SELECT member_id, action, occurred_at, target_id FROM audit_event")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(
        (row.member_id, row.action.as_str(), row.occurred_at, row.target_id),
        (None, "sign_in.failed", OffsetDateTime::UNIX_EPOCH, None)
    );
}

#[sqlx::test]
async fn a_closed_pool_is_unavailable(pool: PgPool) {
    pool.close().await;
    let event = AuditEvent {
        member: None,
        action: AuditAction::SignInFailed,
        occurred_at: SystemTime::UNIX_EPOCH,
    };
    let error = PgAuditLog::new(pool).record(event).await.unwrap_err();
    assert!(
        matches!(error, application::error::AppError::Unavailable(_)),
        "{error:?}"
    );
}
