use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use sqlx::{Executor, PgPool};

use super::*;

const MIGRATION_ROLE: &str = "selah_test_migrate";
const APP_ROLE: &str = "selah_test_app";
const PASSWORD: &str = "selah-test";
const INSUFFICIENT_PRIVILEGE: &str = "42501";

/// Creates the two roles once per cluster, and makes the migration role own the test database, as a deployment does.
async fn as_deployed(options: PgPoolOptions, connect: &PgConnectOptions) -> (PgPool, PgPool) {
    let admin = options.connect_with(connect.clone()).await.unwrap();
    for role in [MIGRATION_ROLE, APP_ROLE] {
        admin
            .execute(sqlx::AssertSqlSafe(format!(
                "DO $$ BEGIN CREATE ROLE {role} LOGIN PASSWORD '{PASSWORD}';
                 EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$"
            )))
            .await
            .unwrap();
    }
    let database = connect.get_database().unwrap();
    admin
        .execute(sqlx::AssertSqlSafe(format!(
            "ALTER DATABASE \"{database}\" OWNER TO {MIGRATION_ROLE}"
        )))
        .await
        .unwrap();
    let pool_as = |role| PgPool::connect_lazy_with(connect.clone().username(role).password(PASSWORD));
    (pool_as(MIGRATION_ROLE), pool_as(APP_ROLE))
}

fn sql_state(error: &Error) -> Option<String> {
    error
        .as_database_error()
        .and_then(sqlx::error::DatabaseError::code)
        .map(std::borrow::Cow::into_owned)
}

#[tokio::test]
async fn probe_fails_within_a_second_when_postgres_is_unreachable() {
    let probe = PostgresProbe::new(lazy_pool("postgres://selah@127.0.0.1:1/selah", 1).unwrap());
    let started = std::time::Instant::now();
    assert!(!probe.probe().await);
    assert!(started.elapsed() < Duration::from_millis(1500));
}

#[test]
fn rejects_an_invalid_url() {
    assert!(lazy_pool("not a url", 1).is_err());
}

#[test]
fn rejects_a_url_of_another_database() {
    assert!(lazy_pool("mysql://selah@127.0.0.1/selah", 1).is_err());
}

#[sqlx::test(migrations = false)]
async fn issue_119_a_query_of_the_server_starts_no_parallel_workers(_: PgPoolOptions, connect: PgConnectOptions) {
    let url = sqlx::ConnectOptions::to_url_lossy(&connect);
    let pool = lazy_pool(url.as_str(), 1).unwrap();
    let workers: String = sqlx::query_scalar("SHOW max_parallel_workers_per_gather")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(workers, "0");
}

#[sqlx::test(migrations = false)]
async fn lists_every_migration_before_the_first_run(pool: PgPool) {
    assert_eq!(
        pending_migrations(&pool).await.unwrap(),
        [
            "1_library",
            "2_identity",
            "3_member role",
            "4_library write",
            "5_mail",
            "6_external identity",
            "7_score file",
            "8_app",
            "9_session revocation",
            "10_music work details",
            "11_invitation",
            "12_version details",
            "13_search",
            "14_totp",
            "15_person",
            "16_work links",
            "17_lyrics",
            "18_passkey",
            "19_library create delete",
            "20_reauthentication",
            "21_score file formats",
            "22_recent version",
        ]
        .map(str::to_owned)
    );
    assert!(!PostgresProbe::new(pool).probe().await);
}

#[sqlx::test(migrations = false)]
async fn migrate_applies_every_migration(options: PgPoolOptions, connect: PgConnectOptions) {
    let (migration, app) = as_deployed(options, &connect).await;
    migrate(&migration, APP_ROLE).await.unwrap();
    assert_eq!(pending_migrations(&app).await.unwrap(), Vec::<String>::new());
    assert!(PostgresProbe::new(app).probe().await);
}

#[sqlx::test(migrations = false)]
async fn migrate_can_run_again(options: PgPoolOptions, connect: PgConnectOptions) {
    let (migration, _) = as_deployed(options, &connect).await;
    migrate(&migration, APP_ROLE).await.unwrap();
    migrate(&migration, APP_ROLE).await.unwrap();
}

#[sqlx::test(migrations = false)]
async fn migrate_fails_when_the_app_role_does_not_exist(options: PgPoolOptions, connect: PgConnectOptions) {
    let (migration, _) = as_deployed(options, &connect).await;
    assert!(migrate(&migration, "selah_no_such_role").await.is_err());
}

#[sqlx::test(migrations = false)]
async fn the_app_role_reads_and_writes_rows(options: PgPoolOptions, connect: PgConnectOptions) {
    let (migration, app) = as_deployed(options, &connect).await;
    migrate(&migration, APP_ROLE).await.unwrap();
    app.execute("INSERT INTO music_work (title) VALUES ('Amazing Grace')")
        .await
        .unwrap();
    app.execute("UPDATE music_work SET title = 'Be Thou My Vision'")
        .await
        .unwrap();
    app.execute("DELETE FROM music_work").await.unwrap();
}

/// The writes that waited for the migration run before the app role has its rights on the new table.
#[sqlx::test(migrations = false)]
async fn the_app_role_writes_the_library_before_it_has_rights_on_the_search_documents(
    options: PgPoolOptions,
    connect: PgConnectOptions,
) {
    let (migration, app) = as_deployed(options, &connect).await;
    migrate(&migration, APP_ROLE).await.unwrap();
    migration
        .execute("REVOKE ALL ON search_document, search_source FROM selah_test_app")
        .await
        .unwrap();
    app.execute("INSERT INTO music_work (title) VALUES ('Amazing Grace')")
        .await
        .unwrap();
    app.execute("INSERT INTO version (music_work_id, catalog_number) SELECT id, 1 FROM music_work")
        .await
        .unwrap();
    let documents: i64 = sqlx::query_scalar("SELECT count(*) FROM search_document")
        .fetch_one(&migration)
        .await
        .unwrap();
    assert_eq!(documents, 2);
}

#[sqlx::test(migrations = false)]
async fn postgres_refuses_schema_changes_by_the_app_role(options: PgPoolOptions, connect: PgConnectOptions) {
    let (migration, app) = as_deployed(options, &connect).await;
    migrate(&migration, APP_ROLE).await.unwrap();
    for statement in [
        "CREATE TABLE intruder (id int)",
        "ALTER TABLE music_work ADD COLUMN intruder int",
        "DROP TABLE version",
        "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time) VALUES (99, 'x', true, '', 0)",
    ] {
        let error = app.execute(statement).await.unwrap_err();
        assert_eq!(
            sql_state(&error).as_deref(),
            Some(INSUFFICIENT_PRIVILEGE),
            "{statement}: {error}"
        );
    }
}

#[sqlx::test(migrations = false)]
async fn postgres_refuses_changes_to_the_activity_log_by_the_app_role(
    options: PgPoolOptions,
    connect: PgConnectOptions,
) {
    let (migration, app) = as_deployed(options, &connect).await;
    migrate(&migration, APP_ROLE).await.unwrap();
    app.execute("INSERT INTO audit_event (action, occurred_at) VALUES ('sign_in.failed', now())")
        .await
        .unwrap();
    app.execute("SELECT * FROM audit_event").await.unwrap();
    for statement in [
        "UPDATE audit_event SET action = 'x'",
        "DELETE FROM audit_event",
        "TRUNCATE audit_event",
    ] {
        let error = app.execute(statement).await.unwrap_err();
        assert_eq!(
            sql_state(&error).as_deref(),
            Some(INSUFFICIENT_PRIVILEGE),
            "{statement}: {error}"
        );
    }
}

#[test]
fn an_unreachable_database_is_unavailable() {
    assert!(matches!(to_app_error(&Error::PoolTimedOut), AppError::Unavailable(_)));
}

#[test]
fn another_database_error_is_unexpected() {
    assert!(matches!(to_app_error(&Error::RowNotFound), AppError::Unexpected(_)));
}

#[test]
fn role_of_reads_the_user_of_the_url() {
    assert_eq!(role_of("postgres://selah_app:secret@db/selah").unwrap(), "selah_app");
}
