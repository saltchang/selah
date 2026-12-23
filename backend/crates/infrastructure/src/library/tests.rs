use std::time::{Duration, SystemTime};

use application::idempotency::IdempotencyKey;
use domain::library::{CatalogNumber, VersionChange};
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
async fn finds_one_work_by_its_id(pool: PgPool) {
    insert(&pool, "One", &[]).await;
    let two = insert(&pool, "Two", &[4]).await;
    let repository = PgMusicWorkRepository::new(pool);
    let MusicWork { summary: work, details } = repository.find(two).await.unwrap();
    assert_eq!(details, WorkDetails::default());
    assert_eq!(
        (work.title.as_str(), work.version_count, work.revision),
        ("Two", 1, Revision(1))
    );
    let missing = repository.find(MusicWorkId::new(Uuid::nil())).await.unwrap_err();
    assert!(matches!(missing, AppError::NotFound), "{missing:?}");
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

const NOW: SystemTime = SystemTime::UNIX_EPOCH;
const DAY: Duration = Duration::from_hours(24);

async fn member(pool: &PgPool) -> domain::shared::MemberId {
    let id =
        sqlx::query_scalar!("INSERT INTO member (email, role) VALUES ('editor@example.com', 'editor') RETURNING id")
            .fetch_one(pool)
            .await
            .unwrap();
    domain::shared::MemberId::new(id)
}

fn event(member: domain::shared::MemberId, action: domain::audit::AuditAction, at: SystemTime) -> AuditEvent {
    AuditEvent {
        member: Some(member),
        action,
        occurred_at: at,
    }
}

fn title(text: &str) -> WorkTitle {
    WorkTitle::parse(text).unwrap()
}

fn new(text: &str) -> NewMusicWork {
    NewMusicWork {
        title: title(text),
        details: WorkDetails::default(),
        version: VersionChange::default(),
    }
}

fn request(content: &str) -> IdempotentRequest {
    IdempotentRequest {
        key: IdempotencyKey::parse("draft-1").unwrap(),
        content: content.into(),
    }
}

fn details() -> WorkDetails {
    WorkDetails {
        subtitle: Subtitle::parse("副標題").ok(),
        year: Year::new(1779).ok(),
        background: Prose::parse("<b>One</b>\n\nTwo").ok(),
        interpretation: Prose::parse("Interpretation").ok(),
    }
}

/// The number of works, versions and activity log records.
async fn counts(pool: &PgPool) -> (i64, i64, i64) {
    let row = sqlx::query!(
        r#"SELECT (SELECT count(*) FROM music_work) AS "works!", (SELECT count(*) FROM version) AS "versions!",
                  (SELECT count(*) FROM audit_event) AS "events!""#
    )
    .fetch_one(pool)
    .await
    .unwrap();
    (row.works, row.versions, row.events)
}

#[sqlx::test]
async fn create_adds_the_first_version_after_the_largest_catalog_number_and_a_record(pool: PgPool) {
    insert(&pool, "Amazing Grace", &[1, 7]).await;
    let member = member(&pool).await;
    let created = event(member, domain::audit::AuditAction::MusicWorkCreated, NOW);
    let work = PgMusicWorkRepository::new(pool.clone())
        .create(&new("奇異恩典"), None, created)
        .await
        .unwrap();
    assert_eq!(
        (work.title.as_str(), work.version_count, work.revision),
        ("奇異恩典", 1, Revision(1))
    );
    let number = sqlx::query_scalar!(
        "SELECT catalog_number FROM version WHERE music_work_id = $1",
        work.id.as_uuid()
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(number, 8);
    let record = sqlx::query!("SELECT action, target_id FROM audit_event")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(
        (record.action.as_str(), record.target_id),
        ("music_work.created", Some(work.id.as_uuid()))
    );
}

#[sqlx::test]
async fn create_uses_a_free_catalog_number_when_the_largest_one_is_taken(pool: PgPool) {
    insert(&pool, "Amazing Grace", &[7, i32::MAX - 1, i32::MAX]).await;
    let member = member(&pool).await;
    let created = event(member, domain::audit::AuditAction::MusicWorkCreated, NOW);
    let work = PgMusicWorkRepository::new(pool.clone())
        .create(&new("奇異恩典"), None, created)
        .await
        .unwrap();
    let number = sqlx::query_scalar!(
        "SELECT catalog_number FROM version WHERE music_work_id = $1",
        work.id.as_uuid()
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(number, 8);
}

#[sqlx::test]
async fn the_same_idempotency_key_creates_one_work_for_a_day(pool: PgPool) {
    let member = member(&pool).await;
    let repository = PgMusicWorkRepository::new(pool.clone());
    let (one, request) = (new("One"), request("one"));
    let create = |at| {
        let created = event(member, domain::audit::AuditAction::MusicWorkCreated, at);
        repository.create(&one, Some(&request), created)
    };
    let first = create(NOW + DAY).await.unwrap();
    assert_eq!(create(NOW + DAY + DAY - Duration::from_secs(1)).await.unwrap(), first);
    assert_eq!(counts(&pool).await, (1, 1, 1));
    assert_ne!(create(NOW + DAY + DAY).await.unwrap().id, first.id);
    assert_eq!(counts(&pool).await, (2, 2, 2));
}

#[sqlx::test]
async fn a_failing_record_writes_no_work_version_or_record(pool: PgPool) {
    let nobody = domain::shared::MemberId::new(Uuid::nil());
    let created = event(nobody, domain::audit::AuditAction::MusicWorkCreated, NOW);
    let error = PgMusicWorkRepository::new(pool.clone())
        .create(&new("One"), None, created)
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Unexpected(_)), "{error:?}");
    assert_eq!(counts(&pool).await, (0, 0, 0));
}

#[sqlx::test]
async fn update_needs_the_current_revision(pool: PgPool) {
    let id = insert(&pool, "One", &[1]).await;
    let member = member(&pool).await;
    let repository = PgMusicWorkRepository::new(pool.clone());
    let two = title("Two");
    let details = details();
    let updated = |revision| {
        let event = event(member, domain::audit::AuditAction::MusicWorkUpdated, NOW);
        repository.update(id, Revision(revision), &two, &details, event)
    };
    let updated_work = updated(1).await.unwrap();
    assert_eq!(updated_work, repository.find(id).await.unwrap());
    assert_eq!(updated_work.details, details);
    let work = updated_work.summary;
    assert_eq!((work.title.as_str(), work.revision), ("Two", Revision(2)));
    assert_eq!(updated(1).await, Err(AppError::PreconditionFailed));
    assert_eq!(counts(&pool).await, (1, 1, 1));
    let missing = event(member, domain::audit::AuditAction::MusicWorkUpdated, NOW);
    let error = repository
        .update(
            MusicWorkId::new(Uuid::nil()),
            Revision(1),
            &title("Two"),
            &details,
            missing,
        )
        .await;
    assert_eq!(error, Err(AppError::NotFound));
}

#[sqlx::test]
async fn update_clears_the_details_that_are_absent(pool: PgPool) {
    let id = insert(&pool, "One", &[1]).await;
    let member = member(&pool).await;
    let repository = PgMusicWorkRepository::new(pool);
    let one = title("One");
    let (all, none) = (details(), WorkDetails::default());
    for (revision, details) in [(1, &all), (2, &none)] {
        let updated = event(member, domain::audit::AuditAction::MusicWorkUpdated, NOW);
        let work = repository.update(id, Revision(revision), &one, details, updated).await;
        assert_eq!(work.unwrap().details, *details);
    }
}

#[sqlx::test]
async fn a_detail_that_breaks_the_domain_rule_is_unexpected(pool: PgPool) {
    let id = insert(&pool, "One", &[]).await;
    let repository = PgMusicWorkRepository::new(pool.clone());
    for column in ["subtitle", "background", "interpretation"] {
        let broken = format!("UPDATE music_work SET {column} = E'a\\u0001b'");
        pool.execute(sqlx::AssertSqlSafe(broken)).await.unwrap();
        let error = repository.find(id).await.unwrap_err();
        let cleared = format!("UPDATE music_work SET {column} = NULL");
        pool.execute(sqlx::AssertSqlSafe(cleared)).await.unwrap();
        assert!(
            matches!(&error, AppError::Unexpected(what) if what.ends_with(column)),
            "{error:?}"
        );
    }
}

#[sqlx::test]
async fn a_failing_update_record_keeps_the_old_title(pool: PgPool) {
    let id = insert(&pool, "One", &[1]).await;
    let nobody = domain::shared::MemberId::new(Uuid::nil());
    let updated = event(nobody, domain::audit::AuditAction::MusicWorkUpdated, NOW);
    assert!(
        PgMusicWorkRepository::new(pool.clone())
            .update(id, Revision(1), &title("Two"), &details(), updated)
            .await
            .is_err()
    );
    let works = PgMusicWorkRepository::new(pool).list(None, 10).await.unwrap();
    assert_eq!((works[0].title.as_str(), works[0].revision), ("One", Revision(1)));
}

#[sqlx::test]
async fn a_stale_update_needs_no_second_connection(
    options: sqlx::postgres::PgPoolOptions,
    connect: sqlx::postgres::PgConnectOptions,
) {
    let pool = options
        .max_connections(1)
        .acquire_timeout(std::time::Duration::from_secs(1))
        .connect_with(connect)
        .await
        .unwrap();
    let id = insert(&pool, "One", &[1]).await;
    let member = member(&pool).await;
    let repository = PgMusicWorkRepository::new(pool);
    let stale = event(member, domain::audit::AuditAction::MusicWorkUpdated, NOW);
    let error = repository
        .update(id, Revision(2), &title("Two"), &details(), stale)
        .await;
    assert_eq!(error, Err(AppError::PreconditionFailed));
}

#[sqlx::test]
async fn create_stores_the_details_and_the_catalog_number_of_the_request(pool: PgPool) {
    insert(&pool, "Amazing Grace", &[1, 7]).await;
    let created = event(member(&pool).await, domain::audit::AuditAction::MusicWorkCreated, NOW);
    let repository = PgMusicWorkRepository::new(pool.clone());
    let numbered = |number| NewMusicWork {
        details: details(),
        version: VersionChange {
            catalog_number: CatalogNumber::new(number).ok(),
            ..VersionChange::default()
        },
        ..new("One")
    };
    let work = repository.create(&numbered(5), None, created).await.unwrap();
    assert_eq!(repository.find(work.id).await.unwrap().details, details());
    let number = sqlx::query_scalar!(
        "SELECT catalog_number FROM version WHERE music_work_id = $1",
        work.id.as_uuid()
    );
    assert_eq!(number.fetch_one(&pool).await.unwrap(), 5);
    let taken = repository.create(&numbered(7), None, created).await;
    assert_eq!(taken, Err(AppError::CatalogNumberTaken));
    assert_eq!(counts(&pool).await, (2, 3, 1));
}

#[sqlx::test]
async fn an_idempotency_key_with_other_content_creates_nothing(pool: PgPool) {
    let member = member(&pool).await;
    let repository = PgMusicWorkRepository::new(pool.clone());
    let create = async |content, at| {
        let created = event(member, domain::audit::AuditAction::MusicWorkCreated, at);
        repository.create(&new(content), Some(&request(content)), created).await
    };
    create("one", NOW + DAY).await.unwrap();
    assert_eq!(create("two", NOW + DAY).await, Err(AppError::IdempotencyKeyReused));
    assert_eq!(counts(&pool).await, (1, 1, 1));
    create("two", NOW + DAY + DAY).await.unwrap();
    assert_eq!(
        create("one", NOW + DAY + DAY).await,
        Err(AppError::IdempotencyKeyReused)
    );
    // The release before migration 0018 stored no content.
    pool.execute("UPDATE idempotency_key SET content_hash = NULL")
        .await
        .unwrap();
    assert!(create("one", NOW + DAY + DAY).await.is_ok());
    assert_eq!(counts(&pool).await, (2, 2, 2));
}

#[sqlx::test]
async fn two_requests_with_one_key_at_the_same_time_create_one_work(pool: PgPool) {
    let created = event(member(&pool).await, domain::audit::AuditAction::MusicWorkCreated, NOW);
    let repository = PgMusicWorkRepository::new(pool.clone());
    let (one, request) = (new("One"), request("one"));
    let create = || repository.create(&one, Some(&request), created);
    let (left, right) = tokio::join!(create(), create());
    assert_eq!(left.unwrap(), right.unwrap());
    assert_eq!(counts(&pool).await, (1, 1, 1));
}

/// The number of rows that belong only to a work or a version, and the number of people and themes.
async fn owned_and_shared(pool: &PgPool) -> (i64, i64) {
    sqlx::query_as(
        "SELECT (SELECT count(*) FROM version) + (SELECT count(*) FROM credit) + (SELECT count(*) FROM music_work_theme)
              + (SELECT count(*) FROM scripture_reference) + (SELECT count(*) FROM related_work)
              + (SELECT count(*) FROM score_file) + (SELECT count(*) FROM search_document),
                (SELECT count(*) FROM person) + (SELECT count(*) FROM theme)",
    )
    .fetch_one(pool)
    .await
    .unwrap()
}

/// A work with two versions, and one row in every table that refers to the work or a version.
async fn linked_work(pool: &PgPool) -> MusicWorkId {
    let work = insert(pool, "One", &[1, 2]).await;
    pool.execute(
        "INSERT INTO person (name) VALUES ('John');
         INSERT INTO theme (name) VALUES ('Grace');
         INSERT INTO credit (person_id, role, music_work_id) SELECT p.id, 'composer', w.id FROM person p, music_work w;
         INSERT INTO credit (person_id, role, version_id)
             SELECT p.id, 'arranger', v.id FROM person p, version v WHERE v.catalog_number = 1;
         INSERT INTO music_work_theme (music_work_id, theme_id) SELECT w.id, t.id FROM music_work w, theme t;
         INSERT INTO scripture_reference (music_work_id, book, start_chapter, end_chapter)
             SELECT id, 'JUD', 1, 1 FROM music_work;
         INSERT INTO stored_file (sha256, size) VALUES (sha256('a'), 1);
         INSERT INTO score_file (version_id, score_type, format, sha256, uploaded_at)
             SELECT id, 'staff', 'pdf', sha256('a'), now() FROM version WHERE catalog_number = 1",
    )
    .await
    .unwrap();
    work
}

#[sqlx::test]
async fn delete_removes_what_belongs_to_the_work_and_keeps_people_and_themes(pool: PgPool) {
    let work = linked_work(&pool).await;
    let other = insert(&pool, "Two", &[3]).await;
    pool.execute("INSERT INTO related_work SELECT min(id::text)::uuid, max(id::text)::uuid FROM music_work")
        .await
        .unwrap();
    // The versions 3, the credits 2, the theme, the reference, the relation, the score file and the documents 5.
    assert_eq!(owned_and_shared(&pool).await, (14, 2));
    let repository = PgMusicWorkRepository::new(pool.clone());
    let deleted = event(member(&pool).await, domain::audit::AuditAction::MusicWorkDeleted, NOW);
    assert_eq!(repository.delete(work, deleted).await, Ok(()));
    // The version of the other work, and the documents of both.
    assert_eq!(owned_and_shared(&pool).await, (3, 2));
    assert_eq!(repository.find(work).await, Err(AppError::NotFound));
    assert_eq!(repository.list(None, 10).await.unwrap()[0].id, other);
    let record: (String, Option<Uuid>, String) =
        sqlx::query_as("SELECT action, target_id, detail->>'title' FROM audit_event")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(
        record,
        ("music_work.deleted".to_owned(), Some(work.as_uuid()), "One".to_owned())
    );
    assert_eq!(repository.delete(work, deleted).await, Err(AppError::NotFound));
    assert_eq!(counts(&pool).await, (1, 1, 1));
}

#[sqlx::test]
async fn a_failing_deletion_record_keeps_the_work(pool: PgPool) {
    let work = linked_work(&pool).await;
    let before = (counts(&pool).await, owned_and_shared(&pool).await);
    let nobody = domain::shared::MemberId::new(Uuid::nil());
    let deleted = event(nobody, domain::audit::AuditAction::MusicWorkDeleted, NOW);
    let error = PgMusicWorkRepository::new(pool.clone()).delete(work, deleted).await;
    assert!(matches!(error, Err(AppError::Unexpected(_))), "{error:?}");
    assert_eq!((counts(&pool).await, owned_and_shared(&pool).await), before);
}
