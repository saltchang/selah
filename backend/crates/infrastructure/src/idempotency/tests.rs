use sqlx::Executor;

use super::*;

#[sqlx::test]
async fn deletes_only_the_keys_that_are_at_least_a_day_old(pool: PgPool) {
    pool.execute(
        "INSERT INTO member (email, role) VALUES ('editor@example.com', 'editor');
         INSERT INTO music_work (title) VALUES ('One');
         INSERT INTO person (name) VALUES ('John');
         INSERT INTO invitation (email, role, expires_at, mail) VALUES ('new@example.com', 'viewer', now(), 'sent');
         CREATE TEMPORARY TABLE stored AS
             SELECT * FROM (VALUES ('old', to_timestamp(0)), ('new', to_timestamp(1))) AS k (key, created_at);
         INSERT INTO idempotency_key (member_id, key, music_work_id, created_at)
             SELECT m.id, k.key, w.id, k.created_at FROM member m, music_work w, stored k;
         INSERT INTO person_idempotency_key (member_id, key, person_id, created_at)
             SELECT m.id, k.key, p.id, k.created_at FROM member m, person p, stored k;
         INSERT INTO invitation_idempotency_key (member_id, key, invitation_id, created_at)
             SELECT m.id, k.key, i.id, k.created_at FROM member m, invitation i, stored k",
    )
    .await
    .unwrap();
    let now = SystemTime::UNIX_EPOCH + LIFETIME;
    assert_eq!(delete_expired_keys(&pool, now).await, Ok(3));
    assert_eq!(delete_expired_keys(&pool, now).await, Ok(0));
    let left: Vec<String> = sqlx::query_scalar(
        "SELECT key FROM idempotency_key UNION ALL SELECT key FROM person_idempotency_key
         UNION ALL SELECT key FROM invitation_idempotency_key",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(left, ["new", "new", "new"]);
    pool.close().await;
    assert!(matches!(
        delete_expired_keys(&pool, now).await,
        Err(AppError::Unavailable(_))
    ));
}
