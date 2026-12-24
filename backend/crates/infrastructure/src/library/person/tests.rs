use std::time::{Duration, SystemTime};

use domain::audit::AuditAction;
use sqlx::Executor;

use super::*;

const NOW: SystemTime = SystemTime::UNIX_EPOCH;
const DAY: Duration = Duration::from_hours(24);

async fn member(pool: &PgPool) -> MemberId {
    let id =
        sqlx::query_scalar("INSERT INTO member (email, role) VALUES ('editor@example.com', 'editor') RETURNING id")
            .fetch_one(pool)
            .await
            .unwrap();
    MemberId::new(id)
}

/// Adds a work with one version.
async fn work(pool: &PgPool, title: &str, number: i32) -> (CreditTarget, CreditTarget) {
    let work: Uuid = sqlx::query_scalar("INSERT INTO music_work (title) VALUES ($1) RETURNING id")
        .bind(title)
        .fetch_one(pool)
        .await
        .unwrap();
    let version: Uuid = sqlx::query_scalar(
        "INSERT INTO version (music_work_id, catalog_number, language) VALUES ($1, $2, 'en') RETURNING id",
    )
    .bind(work)
    .bind(number)
    .fetch_one(pool)
    .await
    .unwrap();
    (
        CreditTarget::MusicWork(MusicWorkId::new(work)),
        CreditTarget::Version(VersionId::new(version)),
    )
}

async fn add_person(pool: &PgPool, name: &str) -> PersonId {
    let id = sqlx::query_scalar("INSERT INTO person (name) VALUES ($1) RETURNING id")
        .bind(name)
        .fetch_one(pool)
        .await
        .unwrap();
    PersonId::new(id)
}

fn name(text: &str) -> PersonName {
    PersonName::parse(text).unwrap()
}

fn event(member: MemberId, action: AuditAction) -> AuditEvent {
    AuditEvent {
        member: Some(member),
        action,
        occurred_at: NOW,
    }
}

fn added(member: MemberId, role: CreditRole, person: PersonId) -> AuditEvent {
    let role = role.as_str();
    event(member, AuditAction::CreditAdded { role, person })
}

fn removed(member: MemberId, role: CreditRole, person: PersonId) -> AuditEvent {
    let role = role.as_str();
    event(member, AuditAction::CreditRemoved { role, person })
}

async fn records(pool: &PgPool) -> Vec<(String, Option<Uuid>, Option<String>)> {
    sqlx::query_as("SELECT action, target_id, detail::text FROM audit_event ORDER BY id")
        .fetch_all(pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn the_best_matches_come_first(pool: PgPool) {
    for name in ["Mary Ann", "Rosann", "Ann Lee", "ANN", "Newton"] {
        add_person(&pool, name).await;
    }
    let repository = PgPersonRepository::new(pool);
    let names = async |count| -> Vec<String> {
        let people = repository.matching(&name("ann"), count).await.unwrap();
        people.iter().map(|person| person.name.as_str().to_owned()).collect()
    };
    assert_eq!(names(20).await, ["ANN", "Ann Lee", "Mary Ann", "Rosann"]);
    assert_eq!(names(2).await, ["ANN", "Ann Lee"]);
    assert_eq!(repository.matching(&name("%"), 20).await, Ok(vec![]));
}

#[sqlx::test]
async fn the_same_idempotency_key_creates_one_person_for_a_day(pool: PgPool) {
    let member = member(&pool).await;
    let repository = PgPersonRepository::new(pool.clone());
    let key = IdempotencyKey::parse("draft-1").unwrap();
    let john = name("John Newton");
    let create = |at| {
        let created = AuditEvent {
            occurred_at: at,
            ..event(member, AuditAction::PersonCreated)
        };
        repository.create(&john, Some(&key), created)
    };
    let first = create(NOW + DAY).await.unwrap();
    assert_eq!((&first.name, first.revision), (&john, Revision(1)));
    assert_eq!(create(NOW + DAY + DAY - Duration::from_secs(1)).await.unwrap(), first);
    assert_eq!(records(&pool).await.len(), 1);
    assert_ne!(create(NOW + DAY + DAY).await.unwrap().id, first.id);
    assert_eq!(records(&pool).await.len(), 2);
}

#[sqlx::test]
async fn two_requests_at_once_with_one_key_create_one_person(pool: PgPool) {
    let member = member(&pool).await;
    let repository = PgPersonRepository::new(pool.clone());
    let key = IdempotencyKey::parse("draft-1").unwrap();
    let john = name("John Newton");
    let create = || repository.create(&john, Some(&key), event(member, AuditAction::PersonCreated));
    let (one, two) = tokio::join!(create(), create());
    assert_eq!(one.unwrap(), two.unwrap());
    assert_eq!(records(&pool).await.len(), 1);
}

#[sqlx::test]
async fn people_without_a_key_can_have_the_same_name(pool: PgPool) {
    let member = member(&pool).await;
    let repository = PgPersonRepository::new(pool.clone());
    let john = name("John Newton");
    let create = || repository.create(&john, None, event(member, AuditAction::PersonCreated));
    let (one, two) = (create().await.unwrap(), create().await.unwrap());
    assert_ne!(one.id, two.id);
    let record = |person: &Person| ("person.created".to_owned(), Some(person.id.as_uuid()), None);
    assert_eq!(records(&pool).await, [record(&one), record(&two)]);
}

#[sqlx::test]
async fn update_needs_the_current_revision(pool: PgPool) {
    let member = member(&pool).await;
    let id = add_person(&pool, "Jon Newton").await;
    let repository = PgPersonRepository::new(pool.clone());
    let john = name("John Newton");
    let update =
        |id, revision| repository.update(id, Revision(revision), &john, event(member, AuditAction::PersonUpdated));
    let updated = update(id, 1).await.unwrap();
    assert_eq!((&updated.name, updated.revision), (&john, Revision(2)));
    assert_eq!(repository.find(id).await, Ok(updated));
    for old in [1, u32::MAX] {
        assert_eq!(update(id, old).await, Err(AppError::PreconditionFailed));
    }
    let missing = PersonId::new(Uuid::nil());
    assert_eq!(update(missing, 1).await, Err(AppError::NotFound));
    assert_eq!(
        records(&pool).await,
        [("person.updated".to_owned(), Some(id.as_uuid()), None)]
    );
}

#[sqlx::test]
async fn a_credit_added_twice_is_one_credit_with_one_record(pool: PgPool) {
    let member = member(&pool).await;
    let john = add_person(&pool, "John Newton").await;
    let (work, _) = work(&pool, "Amazing Grace", 1).await;
    let role = CreditRole::Lyricist;
    let repository = PgPersonRepository::new(pool.clone());
    for _ in 0..2 {
        let result = repository.add_credit(work, role, john, added(member, role, john)).await;
        assert_eq!(result, Ok(()));
    }
    let credits = repository.credits_of(work).await.unwrap();
    assert_eq!(credits.len(), 1);
    assert_eq!((credits[0].role, credits[0].person.id), (role, john));
    for _ in 0..2 {
        let result = repository
            .remove_credit(work, role, john, removed(member, role, john))
            .await;
        assert_eq!(result, Ok(()));
    }
    assert_eq!(repository.credits_of(work).await, Ok(vec![]));
    assert!(repository.find(john).await.is_ok());
    let detail = format!(r#"{{"role": "lyricist", "person_id": "{}"}}"#, john.as_uuid());
    let record = |action: &str| (action.to_owned(), Some(work.as_uuid()), Some(detail.clone()));
    assert_eq!(records(&pool).await, [record("credit.added"), record("credit.removed")]);
}

#[sqlx::test]
async fn credits_come_by_role_and_then_by_name(pool: PgPool) {
    let member = member(&pool).await;
    let (ann, bob) = (add_person(&pool, "Ann").await, add_person(&pool, "Bob").await);
    let (work, version) = work(&pool, "Amazing Grace", 1).await;
    let repository = PgPersonRepository::new(pool);
    for (target, role, person) in [
        (work, CreditRole::Composer, ann),
        (work, CreditRole::Lyricist, bob),
        (work, CreditRole::Lyricist, ann),
        (version, CreditRole::Arranger, ann),
        (version, CreditRole::Translator, bob),
    ] {
        let event = added(member, role, person);
        repository.add_credit(target, role, person, event).await.unwrap();
    }
    let credits = async |target| -> Vec<(CreditRole, PersonId)> {
        let credits = repository.credits_of(target).await.unwrap();
        credits.iter().map(|credit| (credit.role, credit.person.id)).collect()
    };
    let expected = [
        (CreditRole::Lyricist, ann),
        (CreditRole::Lyricist, bob),
        (CreditRole::Composer, ann),
    ];
    assert_eq!(credits(work).await, expected);
    let expected = [(CreditRole::Translator, bob), (CreditRole::Arranger, ann)];
    assert_eq!(credits(version).await, expected);
}

#[sqlx::test]
async fn the_credits_of_a_person_come_in_pages_by_role(pool: PgPool) {
    let member = member(&pool).await;
    let john = add_person(&pool, "John Newton").await;
    let (first, version) = work(&pool, "First", 1).await;
    let (second, _) = work(&pool, "Second", 2).await;
    let repository = PgPersonRepository::new(pool);
    for (target, role) in [
        (version, CreditRole::Arranger),
        (first, CreditRole::Composer),
        (second, CreditRole::Lyricist),
        (first, CreditRole::Lyricist),
    ] {
        let event = added(member, role, john);
        repository.add_credit(target, role, john, event).await.unwrap();
    }
    let mut after = None;
    for (role, title, target) in [
        (CreditRole::Lyricist, "First", first),
        (CreditRole::Lyricist, "Second", second),
        (CreditRole::Composer, "First", first),
        (CreditRole::Arranger, "First", version),
    ] {
        let page = repository.credits_by(john, after, 1).await.unwrap();
        let credit = &page[0];
        assert_eq!((credit.role, credit.title.as_str()), (role, title));
        assert_eq!(credit.key().target, target.as_uuid());
        after = Some(credit.key());
    }
    let all = repository.credits_by(john, None, 9).await.unwrap();
    let versions: Vec<_> = all.iter().filter_map(|credit| credit.version.as_ref()).collect();
    assert_eq!(versions.len(), 1);
    assert_eq!(versions[0].catalog_number.get(), 1);
    assert_eq!(versions[0].language.as_ref().map(Language::as_str), Some("en"));
    assert_eq!(repository.credits_by(john, after, 1).await, Ok(vec![]));
}

#[sqlx::test]
async fn a_missing_person_work_or_version_is_not_found(pool: PgPool) {
    let member = member(&pool).await;
    let john = add_person(&pool, "John Newton").await;
    let (work, version) = work(&pool, "Amazing Grace", 1).await;
    let repository = PgPersonRepository::new(pool.clone());
    let nobody = PersonId::new(Uuid::nil());
    let no_work = CreditTarget::MusicWork(MusicWorkId::new(Uuid::nil()));
    let no_version = CreditTarget::Version(VersionId::new(Uuid::nil()));
    assert_eq!(repository.find(nobody).await, Err(AppError::NotFound));
    assert_eq!(repository.credits_by(nobody, None, 1).await, Err(AppError::NotFound));
    assert_eq!(repository.credits_by(john, None, 1).await, Ok(vec![]));
    for target in [no_work, no_version] {
        assert_eq!(repository.credits_of(target).await, Err(AppError::NotFound));
    }
    for (target, role, person) in [
        (no_work, CreditRole::Lyricist, john),
        (no_version, CreditRole::Arranger, john),
        (work, CreditRole::Lyricist, nobody),
        (version, CreditRole::Arranger, nobody),
    ] {
        let event = added(member, role, person);
        let result = repository.add_credit(target, role, person, event).await;
        assert_eq!(result, Err(AppError::NotFound));
    }
    assert_eq!(records(&pool).await.len(), 0);
}

#[sqlx::test]
async fn a_failing_record_changes_nothing(pool: PgPool) {
    let john = add_person(&pool, "John Newton").await;
    let (work, _) = work(&pool, "Amazing Grace", 1).await;
    let nobody = MemberId::new(Uuid::nil());
    let repository = PgPersonRepository::new(pool.clone());
    let role = CreditRole::Lyricist;
    let results = [
        repository
            .create(&name("Ann"), None, event(nobody, AuditAction::PersonCreated))
            .await
            .map(|_| ()),
        repository
            .update(
                john,
                Revision(1),
                &name("Ann"),
                event(nobody, AuditAction::PersonUpdated),
            )
            .await
            .map(|_| ()),
        repository.add_credit(work, role, john, added(nobody, role, john)).await,
    ];
    for result in results {
        assert!(matches!(result, Err(AppError::Unexpected(_))), "{result:?}");
    }
    let people: Vec<String> = sqlx::query_scalar("SELECT name FROM person")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(people, ["John Newton"]);
    assert_eq!(repository.credits_of(work).await, Ok(vec![]));
}

#[sqlx::test]
async fn the_database_refuses_a_role_of_another_target(pool: PgPool) {
    let john = add_person(&pool, "John Newton").await;
    let (work, version) = work(&pool, "Amazing Grace", 1).await;
    for (target, role) in [(work, "arranger"), (version, "lyricist"), (work, "singer")] {
        let (work, version) = columns(target);
        let result =
            sqlx::query("INSERT INTO credit (person_id, role, music_work_id, version_id) VALUES ($1, $2, $3, $4)")
                .bind(john.as_uuid())
                .bind(role)
                .bind(work)
                .bind(version)
                .execute(&pool)
                .await;
        assert!(result.is_err(), "{role}");
    }
}

#[sqlx::test]
async fn a_name_that_breaks_the_domain_rule_is_unexpected(pool: PgPool) {
    pool.execute("INSERT INTO person (name) VALUES (E'a\\u0001b')")
        .await
        .unwrap();
    let error = PgPersonRepository::new(pool).matching(&name("a"), 1).await.unwrap_err();
    assert!(
        matches!(&error, AppError::Unexpected(what) if what.ends_with("name")),
        "{error:?}"
    );
}

#[sqlx::test]
async fn a_closed_pool_is_unavailable(pool: PgPool) {
    pool.close().await;
    let repository = PgPersonRepository::new(pool);
    let member = MemberId::new(Uuid::nil());
    let person = PersonId::new(Uuid::nil());
    let target = CreditTarget::MusicWork(MusicWorkId::new(Uuid::nil()));
    let role = CreditRole::Lyricist;
    let john = name("John Newton");
    let key = IdempotencyKey::parse("draft-1").unwrap();
    let created = event(member, AuditAction::PersonCreated);
    let results = [
        repository.matching(&john, 1).await.map(|_| ()),
        repository.find(person).await.map(|_| ()),
        repository.create(&john, None, created).await.map(|_| ()),
        repository.create(&john, Some(&key), created).await.map(|_| ()),
        repository.update(person, Revision(1), &john, created).await.map(|_| ()),
        repository.credits_of(target).await.map(|_| ()),
        repository.credits_by(person, None, 1).await.map(|_| ()),
        repository.add_credit(target, role, person, created).await,
        repository.remove_credit(target, role, person, created).await,
    ];
    for result in results {
        assert!(matches!(result, Err(AppError::Unavailable(_))), "{result:?}");
    }
}
