use sqlx::{Executor, PgPool};

use super::*;

async fn insert(pool: &PgPool, title: &str, catalog_numbers: &[i32]) -> MusicWorkId {
    let id = sqlx::query_scalar!("INSERT INTO music_work (title) VALUES ($1) RETURNING id", title)
        .fetch_one(pool)
        .await
        .unwrap();
    for number in catalog_numbers {
        sqlx::query!(
            "INSERT INTO version (music_work_id, catalog_number) VALUES ($1, $2)",
            id,
            number
        )
        .execute(pool)
        .await
        .unwrap();
    }
    MusicWorkId::new(id)
}

fn titles(works: &[MusicWorkSummary]) -> Vec<(&str, u32)> {
    works
        .iter()
        .map(|work| (work.title.as_str(), work.version_count))
        .collect()
}

#[sqlx::test]
async fn lists_works_in_creation_order_with_their_version_counts(pool: PgPool) {
    insert(&pool, "Amazing Grace", &[1, 2]).await;
    insert(&pool, "奇異恩典", &[3]).await;
    let works = PgMusicWorkRepository::new(pool).list(None, 10).await.unwrap();
    assert_eq!(titles(&works), vec![("Amazing Grace", 2), ("奇異恩典", 1)]);
}

#[sqlx::test]
async fn lists_at_most_count_works_after_the_cursor(pool: PgPool) {
    let first = insert(&pool, "One", &[]).await;
    insert(&pool, "Two", &[]).await;
    insert(&pool, "Three", &[]).await;
    let works = PgMusicWorkRepository::new(pool).list(Some(first), 1).await.unwrap();
    assert_eq!(titles(&works), vec![("Two", 0)]);
}

#[sqlx::test]
async fn a_title_that_breaks_the_domain_rule_is_unexpected(pool: PgPool) {
    pool.execute("INSERT INTO music_work (title) VALUES (E'Amazing\\u0001Grace')")
        .await
        .unwrap();
    let error = PgMusicWorkRepository::new(pool).list(None, 10).await.unwrap_err();
    assert!(matches!(error, AppError::Unexpected(_)), "{error:?}");
}

#[sqlx::test]
async fn a_closed_pool_is_unavailable(pool: PgPool) {
    pool.close().await;
    let error = PgMusicWorkRepository::new(pool).list(None, 10).await.unwrap_err();
    assert!(matches!(error, AppError::Unavailable(_)), "{error:?}");
}
