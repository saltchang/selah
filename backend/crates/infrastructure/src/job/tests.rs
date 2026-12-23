use std::time::Duration;

use application::identity::{IdentityStore, SignInLinkStore};
use domain::identity::{Email, MfaPolicy, TokenHash};

use super::*;
use crate::identity::PgIdentityStore;

const NOW: SystemTime = SystemTime::UNIX_EPOCH;
const MINUTE: Duration = Duration::from_mins(1);

async fn with_job(pool: &PgPool) -> (PgJobQueue, SignInAttemptId) {
    let store = PgIdentityStore::new(pool.clone(), MfaPolicy::Optional);
    let email = Email::parse("member@example.org").unwrap();
    store.administrator(&email).await.unwrap();
    store.start_attempt(TokenHash([1; 32]), &email, NOW).await.unwrap();
    let attempt = sqlx::query_scalar!(r#"SELECT id AS "id!" FROM sign_in_attempt"#)
        .fetch_one(pool)
        .await
        .unwrap();
    (PgJobQueue::new(pool.clone()), SignInAttemptId::new(attempt))
}

async fn row(pool: &PgPool) -> (String, i32, Option<String>) {
    let row = sqlx::query!("SELECT status, tries, last_error FROM job")
        .fetch_one(pool)
        .await
        .unwrap();
    (row.status, row.tries, row.last_error)
}

#[sqlx::test]
async fn a_new_job_is_due_at_once_and_claimed_by_one_worker_until_its_lease_ends(pool: PgPool) {
    let (queue, attempt) = with_job(&pool).await;

    let claimed = queue.claim(NOW, NOW + MINUTE).await.unwrap().unwrap();

    assert_eq!(claimed.job, Job::SendSignInLink(attempt));
    assert_eq!(claimed.tries, 1);
    assert_eq!(queue.claim(NOW, NOW + MINUTE).await.unwrap(), None);
    let again = queue.claim(NOW + MINUTE, NOW + 2 * MINUTE).await.unwrap().unwrap();
    assert_eq!((again.id, again.tries), (claimed.id, 2));
}

#[sqlx::test]
async fn a_completed_job_is_removed(pool: PgPool) {
    let (queue, _) = with_job(&pool).await;
    let claimed = queue.claim(NOW, NOW + MINUTE).await.unwrap().unwrap();

    queue.complete(claimed.id).await.unwrap();

    assert_eq!(queue.claim(NOW + MINUTE, NOW + MINUTE).await.unwrap(), None);
    let jobs = sqlx::query_scalar!(r#"SELECT count(*) AS "count!" FROM job"#)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(jobs, 0);
}

#[sqlx::test]
async fn a_retried_job_is_due_again_at_its_time_and_keeps_the_error(pool: PgPool) {
    let (queue, _) = with_job(&pool).await;
    let claimed = queue.claim(NOW, NOW + MINUTE).await.unwrap().unwrap();

    queue.retry(claimed.id, NOW + 2 * MINUTE, "smtp down").await.unwrap();

    assert_eq!(queue.claim(NOW + MINUTE, NOW + MINUTE).await.unwrap(), None);
    assert!(queue.claim(NOW + 2 * MINUTE, NOW + 3 * MINUTE).await.unwrap().is_some());
    assert_eq!(
        row(&pool).await,
        ("pending".to_owned(), 2, Some("smtp down".to_owned()))
    );
}

#[sqlx::test]
async fn a_failed_job_is_never_claimed_again(pool: PgPool) {
    let (queue, _) = with_job(&pool).await;
    let claimed = queue.claim(NOW, NOW + MINUTE).await.unwrap().unwrap();

    queue.fail(claimed.id, "smtp down").await.unwrap();

    assert_eq!(queue.claim(NOW + 60 * MINUTE, NOW).await.unwrap(), None);
    assert_eq!(row(&pool).await, ("failed".to_owned(), 1, Some("smtp down".to_owned())));
}

#[sqlx::test]
async fn deleting_the_attempt_deletes_its_job(pool: PgPool) {
    let (queue, attempt) = with_job(&pool).await;

    sqlx::query!("DELETE FROM sign_in_attempt WHERE id = $1", attempt.as_uuid())
        .execute(&pool)
        .await
        .unwrap();

    assert_eq!(queue.claim(NOW, NOW).await.unwrap(), None);
}

#[test]
fn a_row_of_an_unknown_kind_is_unexpected() {
    assert!(matches!(
        job_of("send_reminder", None, None),
        Err(AppError::Unexpected(_))
    ));
    assert!(matches!(
        job_of(SEND_SIGN_IN_LINK, None, None),
        Err(AppError::Unexpected(_))
    ));
}
