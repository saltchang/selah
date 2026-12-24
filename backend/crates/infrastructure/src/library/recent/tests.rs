use std::time::Duration;

use super::*;

async fn member(pool: &PgPool, email: &str) -> MemberId {
    let id = sqlx::query_scalar("INSERT INTO member (email, role) VALUES ($1, 'viewer') RETURNING id")
        .bind(email)
        .fetch_one(pool)
        .await
        .unwrap();
    MemberId::new(id)
}

/// Versions 1 to `count` of a new work.
async fn versions(pool: &PgPool, count: i32) -> Vec<VersionId> {
    let ids: Vec<Uuid> = sqlx::query_scalar(
        "WITH w AS (INSERT INTO music_work (title) VALUES ('Grace') RETURNING id)
         INSERT INTO version (music_work_id, catalog_number, language, musical_key)
         SELECT w.id, n, 'zh-Hant', 'Bb' FROM w, generate_series(1, $1) n ORDER BY n
         RETURNING id",
    )
    .bind(count)
    .fetch_all(pool)
    .await
    .unwrap();
    ids.into_iter().map(VersionId::new).collect()
}

fn at(second: u64) -> SystemTime {
    SystemTime::UNIX_EPOCH + Duration::from_secs(second)
}

async fn numbers(repository: &PgRecentVersionRepository, member: MemberId) -> Vec<u32> {
    let listed = repository.opened_by(member, 20).await.unwrap();
    listed.iter().map(|version| version.catalog_number.get()).collect()
}

#[sqlx::test]
async fn lists_each_version_once_from_the_last_one_opened(pool: PgPool) {
    let repository = PgRecentVersionRepository::new(pool.clone());
    let member = member(&pool, "a@selah.test").await;
    let opened = versions(&pool, 3).await;

    for (second, index) in [(1, 0), (2, 1), (3, 2), (4, 0)] {
        repository.record(member, opened[index], at(second), 20).await.unwrap();
    }

    assert_eq!(numbers(&repository, member).await, [1, 3, 2]);
}

#[sqlx::test]
async fn a_listed_version_has_its_work_and_its_details(pool: PgPool) {
    let repository = PgRecentVersionRepository::new(pool.clone());
    let member = member(&pool, "a@selah.test").await;
    let version = versions(&pool, 1).await[0];

    repository.record(member, version, at(1), 20).await.unwrap();

    let listed = repository.opened_by(member, 20).await.unwrap();
    let [recent] = listed.as_slice() else {
        panic!("expected one version, got {listed:?}");
    };
    assert_eq!(recent.id, version);
    assert_eq!(recent.title.as_str(), "Grace");
    assert_eq!(recent.kind, VersionKind::Translation);
    assert_eq!(recent.language, Language::parse("zh-Hant").ok());
    assert_eq!(recent.key, MusicalKey::parse("Bb").ok());
}

#[sqlx::test]
async fn a_member_sees_no_version_that_another_member_opened(pool: PgPool) {
    let repository = PgRecentVersionRepository::new(pool.clone());
    let first = member(&pool, "a@selah.test").await;
    let second = member(&pool, "b@selah.test").await;
    let version = versions(&pool, 1).await[0];

    repository.record(first, version, at(1), 20).await.unwrap();

    assert_eq!(numbers(&repository, second).await, [0_u32; 0]);
}

#[sqlx::test]
async fn keeps_only_the_last_versions_of_the_member(pool: PgPool) {
    let repository = PgRecentVersionRepository::new(pool.clone());
    let first = member(&pool, "a@selah.test").await;
    let second = member(&pool, "b@selah.test").await;
    let opened = versions(&pool, 21).await;
    repository.record(second, opened[0], at(1), 20).await.unwrap();

    for (second, version) in (1..).zip(&opened) {
        repository.record(first, *version, at(second), 20).await.unwrap();
    }

    let rows: Option<i64> = sqlx::query_scalar("SELECT count(*) FROM recent_version WHERE member_id = $1")
        .bind(first.as_uuid())
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(rows, Some(20));
    assert_eq!(numbers(&repository, first).await, (2..=21).rev().collect::<Vec<u32>>());
    assert_eq!(numbers(&repository, second).await, [1]);
}

#[sqlx::test]
async fn requests_at_the_same_time_keep_no_more_than_the_limit(pool: PgPool) {
    let repository = std::sync::Arc::new(PgRecentVersionRepository::new(pool.clone()));
    let member = member(&pool, "a@selah.test").await;
    let opened = versions(&pool, 8).await;

    let requests: Vec<_> = (1..)
        .zip(opened)
        .map(|(second, version)| {
            let repository = repository.clone();
            tokio::spawn(async move { repository.record(member, version, at(second), 2).await })
        })
        .collect();
    for request in requests {
        request.await.unwrap().unwrap();
    }

    assert_eq!(numbers(&repository, member).await.len(), 2);
}

#[sqlx::test]
async fn a_deleted_version_leaves_every_list(pool: PgPool) {
    let repository = PgRecentVersionRepository::new(pool.clone());
    let first = member(&pool, "a@selah.test").await;
    let second = member(&pool, "b@selah.test").await;
    let opened = versions(&pool, 2).await;
    for reader in [first, second] {
        repository.record(reader, opened[0], at(1), 20).await.unwrap();
        repository.record(reader, opened[1], at(2), 20).await.unwrap();
    }

    sqlx::query("DELETE FROM version WHERE id = $1")
        .bind(opened[0].as_uuid())
        .execute(&pool)
        .await
        .unwrap();

    assert_eq!(numbers(&repository, first).await, [2]);
    assert_eq!(numbers(&repository, second).await, [2]);
}

#[sqlx::test]
async fn a_version_that_does_not_exist_is_not_recorded(pool: PgPool) {
    let repository = PgRecentVersionRepository::new(pool.clone());
    let member = member(&pool, "a@selah.test").await;
    let missing = VersionId::new(Uuid::from_u128(1));

    assert_eq!(
        repository.record(member, missing, at(1), 20).await,
        Err(AppError::NotFound)
    );
}
