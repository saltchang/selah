use std::time::SystemTime;

use application::idempotency::IdempotencyKey;
use domain::audit::AuditAction;
use domain::library::FieldChange;
use domain::shared::MemberId;
use sqlx::Executor;

use super::*;

struct Library {
    member: MemberId,
    work: MusicWorkId,
    /// The versions with the catalog numbers 1 and 2.
    versions: [VersionId; 2],
}

/// One work whose versions have only the columns that they had before migration 0012.
async fn library(pool: &PgPool) -> Library {
    let member =
        sqlx::query_scalar("INSERT INTO member (email, role) VALUES ('editor@example.com', 'editor') RETURNING id")
            .fetch_one(pool)
            .await
            .unwrap();
    let work: Uuid = sqlx::query_scalar("INSERT INTO music_work (title) VALUES ('Amazing Grace') RETURNING id")
        .fetch_one(pool)
        .await
        .unwrap();
    let mut versions = [VersionId::new(Uuid::nil()); 2];
    for (number, version) in (1..).zip(&mut versions) {
        let id = sqlx::query_scalar("INSERT INTO version (music_work_id, catalog_number) VALUES ($1, $2) RETURNING id")
            .bind(work)
            .bind(number)
            .fetch_one(pool)
            .await
            .unwrap();
        *version = VersionId::new(id);
    }
    Library {
        member: MemberId::new(member),
        work: MusicWorkId::new(work),
        versions,
    }
}

fn empty(number: i64) -> VersionDetails {
    VersionDetails::empty(CatalogNumber::new(number).unwrap())
}

fn section(label: &str, text: &str) -> LyricSection {
    LyricSection {
        kind: SectionKind::Verse,
        label: SectionLabel::parse(label).unwrap(),
        text: Prose::parse(text).unwrap(),
    }
}

fn full(number: i64) -> VersionDetails {
    VersionDetails {
        kind: VersionKind::Recording,
        language: Language::parse("zh-Hant").ok(),
        key: MusicalKey::parse("F#m").ok(),
        time_signature: TimeSignature::parse("6/8").ok(),
        bpm: Bpm::new(72).ok(),
        copyright: Prose::parse("© 2026").ok(),
        lyrics: Lyrics::new(vec![section("V1", "清晨的光\n照進小窗"), section("C", "再唱一次")]).unwrap(),
        ..empty(number)
    }
}

fn event(member: MemberId, renumbered: Option<(u32, u32)>) -> AuditEvent {
    AuditEvent {
        member: Some(member),
        action: AuditAction::VersionUpdated { renumbered },
        occurred_at: SystemTime::UNIX_EPOCH,
    }
}

async fn records(pool: &PgPool) -> Vec<(String, Option<Uuid>, Option<String>)> {
    sqlx::query_as("SELECT action, target_id, detail::text FROM audit_event ORDER BY id")
        .fetch_all(pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn a_version_from_before_the_details_is_a_translation_without_details(pool: PgPool) {
    let library = library(&pool).await;
    let repository = PgVersionRepository::new(pool);
    let found = repository.find(library.versions[0]).await.unwrap();
    assert_eq!((found.work, found.revision), (library.work, Revision(1)));
    assert_eq!((&found.details, &found.score_files), (&empty(1), &vec![]));
    let listed = repository.of_work(library.work).await.unwrap();
    assert_eq!(
        listed.iter().map(|version| version.id).collect::<Vec<_>>(),
        library.versions
    );
    assert_eq!(listed[0], found);
}

#[sqlx::test]
async fn a_missing_work_or_version_is_not_found(pool: PgPool) {
    let library = library(&pool).await;
    let empty_work: Uuid = sqlx::query_scalar("INSERT INTO music_work (title) VALUES ('Empty') RETURNING id")
        .fetch_one(&pool)
        .await
        .unwrap();
    let repository = PgVersionRepository::new(pool);
    let missing = VersionId::new(Uuid::nil());
    assert_eq!(repository.of_work(MusicWorkId::new(empty_work)).await, Ok(vec![]));
    assert_eq!(
        repository.of_work(MusicWorkId::new(Uuid::nil())).await,
        Err(AppError::NotFound)
    );
    assert_eq!(repository.find(missing).await, Err(AppError::NotFound));
    let updated = repository
        .update(missing, Revision(1), &empty(3), event(library.member, None))
        .await;
    assert_eq!(updated, Err(AppError::NotFound));
}

#[sqlx::test]
async fn each_score_file_belongs_to_its_version(pool: PgPool) {
    let library = library(&pool).await;
    pool.execute("INSERT INTO stored_file (sha256, size) VALUES (decode(repeat('01', 32), 'hex'), 10)")
        .await
        .unwrap();
    for version in library.versions {
        sqlx::query(
            "INSERT INTO score_file (version_id, score_type, format, sha256, uploaded_at)
             VALUES ($1, 'staff', 'pdf', decode(repeat('01', 32), 'hex'), now())",
        )
        .bind(version.as_uuid())
        .execute(&pool)
        .await
        .unwrap();
    }
    let listed = PgVersionRepository::new(pool).of_work(library.work).await.unwrap();
    for version in listed {
        let owners: Vec<_> = version.score_files.iter().map(|file| file.version).collect();
        assert_eq!(owners, [version.id]);
    }
}

#[sqlx::test]
async fn update_sets_and_clears_each_detail_with_a_record(pool: PgPool) {
    let library = library(&pool).await;
    let id = library.versions[0];
    let repository = PgVersionRepository::new(pool.clone());
    let renumbered = event(library.member, Some((1, 9)));
    let updated = repository.update(id, Revision(1), &full(9), renumbered).await.unwrap();
    assert_eq!((&updated.details, updated.revision), (&full(9), Revision(2)));
    assert_eq!(repository.find(id).await, Ok(updated));
    let same_number = event(library.member, None);
    let cleared = repository.update(id, Revision(2), &empty(9), same_number).await;
    assert_eq!(cleared.unwrap().details, empty(9));
    let record = |detail: Option<&str>| {
        let detail = detail.map(str::to_owned);
        ("version.updated".to_owned(), Some(id.as_uuid()), detail)
    };
    let numbers = r#"{"catalog_number": {"new": 9, "old": 1}}"#;
    assert_eq!(records(&pool).await, [record(Some(numbers)), record(None)]);
}

#[sqlx::test]
async fn a_taken_number_or_an_old_revision_changes_nothing(pool: PgPool) {
    let library = library(&pool).await;
    let id = library.versions[0];
    let repository = PgVersionRepository::new(pool.clone());
    let update = |revision, number, member| {
        let details = full(number);
        let repository = &repository;
        async move {
            repository
                .update(id, Revision(revision), &details, event(member, None))
                .await
        }
    };
    assert_eq!(update(1, 2, library.member).await, Err(AppError::CatalogNumberTaken));
    for old in [2, u32::MAX] {
        assert_eq!(update(old, 3, library.member).await, Err(AppError::PreconditionFailed));
    }
    let nobody = update(1, 3, MemberId::new(Uuid::nil())).await;
    assert!(matches!(nobody, Err(AppError::Unexpected(_))), "{nobody:?}");
    assert_eq!(repository.find(id).await.unwrap().details, empty(1));
    assert_eq!(records(&pool).await.len(), 0);
}

#[sqlx::test]
async fn a_closed_pool_is_unavailable(pool: PgPool) {
    let library = library(&pool).await;
    pool.close().await;
    let repository = PgVersionRepository::new(pool);
    let id = library.versions[0];
    let results = [
        repository.of_work(library.work).await.map(|_| ()),
        repository.find(id).await.map(|_| ()),
        repository
            .update(id, Revision(1), &empty(1), event(library.member, None))
            .await
            .map(|_| ()),
    ];
    for result in results {
        assert!(matches!(result, Err(AppError::Unavailable(_))), "{result:?}");
    }
}

fn done(member: MemberId, action: AuditAction) -> AuditEvent {
    AuditEvent {
        action,
        ..event(member, None)
    }
}

fn request(content: &str) -> IdempotentRequest {
    IdempotentRequest {
        key: IdempotencyKey::parse("draft-1").unwrap(),
        content: content.into(),
    }
}

/// The change that makes a new version have the details of `full`.
fn filled(number: Option<i64>) -> VersionChange {
    let details = full(1);
    VersionChange {
        catalog_number: number.map(|number| CatalogNumber::new(number).unwrap()),
        kind: Some(details.kind),
        language: details.language.map_or(FieldChange::Keep, FieldChange::Set),
        key: details.key.map_or(FieldChange::Keep, FieldChange::Set),
        time_signature: details.time_signature.map_or(FieldChange::Keep, FieldChange::Set),
        bpm: details.bpm.map_or(FieldChange::Keep, FieldChange::Set),
        copyright: details.copyright.map_or(FieldChange::Keep, FieldChange::Set),
        lyrics: Some(details.lyrics),
    }
}

#[sqlx::test]
async fn create_adds_a_version_with_its_details_a_document_and_a_record(pool: PgPool) {
    let library = library(&pool).await;
    let repository = PgVersionRepository::new(pool.clone());
    let created = done(library.member, AuditAction::VersionCreated);
    let assigned = repository
        .create(library.work, &filled(None), None, created)
        .await
        .unwrap();
    assert_eq!((&assigned.details, assigned.revision), (&full(3), Revision(1)));
    assert_eq!(repository.find(assigned.id).await.unwrap(), assigned);
    let custom = repository
        .create(library.work, &filled(Some(90)), None, created)
        .await
        .unwrap();
    assert_eq!(custom.details, full(90));
    let taken = repository.create(library.work, &filled(Some(90)), None, created).await;
    assert_eq!(taken, Err(AppError::CatalogNumberTaken));
    let missing = MusicWorkId::new(Uuid::nil());
    let missing = repository.create(missing, &filled(None), None, created).await;
    assert_eq!(missing, Err(AppError::NotFound));
    let lyrics: String = sqlx::query_scalar("SELECT lyrics FROM search_document WHERE target_id = $1")
        .bind(assigned.id.as_uuid())
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(lyrics.contains("清晨的光"), "{lyrics}");
    let record = |version: &Version| ("version.created".to_owned(), Some(version.id.as_uuid()), None);
    assert_eq!(records(&pool).await, vec![record(&assigned), record(&custom)]);
}

#[sqlx::test]
async fn the_same_request_creates_one_version(pool: PgPool) {
    let library = library(&pool).await;
    let repository = PgVersionRepository::new(pool.clone());
    let created = done(library.member, AuditAction::VersionCreated);
    let create = async |content| {
        repository
            .create(library.work, &filled(None), Some(&request(content)), created)
            .await
    };
    let first = create("one").await.unwrap();
    assert_eq!(create("one").await.unwrap(), first);
    assert_eq!(create("two").await, Err(AppError::IdempotencyKeyReused));
    assert_eq!(repository.of_work(library.work).await.unwrap().len(), 3);
    // A key that created a music work.
    sqlx::query("UPDATE idempotency_key SET version_id = NULL, content_hash = NULL")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(create("one").await, Err(AppError::IdempotencyKeyReused));
}

#[sqlx::test]
async fn delete_removes_a_version_until_one_is_left(pool: PgPool) {
    let library = library(&pool).await;
    let repository = PgVersionRepository::new(pool.clone());
    let deleted = done(library.member, AuditAction::VersionDeleted);
    let [first, last] = library.versions;
    assert_eq!(repository.delete(first, deleted).await, Ok(()));
    assert_eq!(repository.delete(first, deleted).await, Err(AppError::NotFound));
    assert_eq!(repository.delete(last, deleted).await, Err(AppError::Conflict));
    let left = repository.of_work(library.work).await.unwrap();
    assert_eq!(left.iter().map(|version| version.id).collect::<Vec<_>>(), [last]);
    let documents: i64 = sqlx::query_scalar("SELECT count(*) FROM search_document WHERE version_id = $1")
        .bind(first.as_uuid())
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(documents, 0);
    assert_eq!(
        records(&pool).await,
        vec![(
            "version.deleted".to_owned(),
            Some(first.as_uuid()),
            Some(r#"{"catalog_number": "1"}"#.to_owned())
        )]
    );
}

#[sqlx::test]
async fn two_deletions_at_the_same_time_keep_one_version(pool: PgPool) {
    let library = library(&pool).await;
    let repository = PgVersionRepository::new(pool);
    let deleted = done(library.member, AuditAction::VersionDeleted);
    let [first, second] = library.versions;
    let results = tokio::join!(repository.delete(first, deleted), repository.delete(second, deleted));
    assert!(
        matches!(
            results,
            (Ok(()), Err(AppError::Conflict)) | (Err(AppError::Conflict), Ok(()))
        ),
        "{results:?}"
    );
    assert_eq!(repository.of_work(library.work).await.unwrap().len(), 1);
}

#[sqlx::test]
async fn a_failing_record_keeps_the_versions(pool: PgPool) {
    let library = library(&pool).await;
    let repository = PgVersionRepository::new(pool);
    let nobody = MemberId::new(Uuid::nil());
    let created = done(nobody, AuditAction::VersionCreated);
    assert!(
        repository
            .create(library.work, &filled(None), None, created)
            .await
            .is_err()
    );
    let deleted = done(nobody, AuditAction::VersionDeleted);
    assert!(repository.delete(library.versions[0], deleted).await.is_err());
    let left = repository.of_work(library.work).await.unwrap();
    assert_eq!(
        left.iter().map(|version| version.id).collect::<Vec<_>>(),
        library.versions
    );
}
