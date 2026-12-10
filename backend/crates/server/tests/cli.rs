#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]

use std::io::{BufRead, BufReader};
use std::net::TcpListener;
use std::process::{Child, ChildStdout, Command, Stdio};

use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use sqlx::{ConnectOptions, Executor};

const UNREACHABLE_DATABASE: &str = "postgres://selah@127.0.0.1:1/selah";
const MIGRATION_ROLE: &str = "selah_test_migrate";
const APP_ROLE: &str = "selah_test_app";
const PASSWORD: &str = "selah-test";

fn serve(envs: &[(&str, &str)]) -> Child {
    selah("serve", envs)
}

fn selah(command: &str, envs: &[(&str, &str)]) -> Child {
    Command::new(env!("CARGO_BIN_EXE_selah"))
        .arg(command)
        .env("SELAH_HTTP__ADDR", "127.0.0.1:0")
        .env("SELAH_METRICS__ADDR", "127.0.0.1:0")
        .env("SELAH_DATABASE__URL", UNREACHABLE_DATABASE)
        .envs(envs.iter().copied())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap()
}

fn read_until(stdout: &mut BufReader<ChildStdout>, message: &str) {
    let expected = format!("\"message\":\"{message}\"");
    let found = stdout.lines().map(Result::unwrap).any(|line| line.contains(&expected));
    assert!(found, "no {message:?} log before the output ended");
}

fn exit_and_log(envs: &[(&str, &str)]) -> (bool, String) {
    run_and_log("serve", envs)
}

fn run_and_log(command: &str, envs: &[(&str, &str)]) -> (bool, String) {
    let output = selah(command, envs).wait_with_output().unwrap();
    (output.status.success(), String::from_utf8(output.stdout).unwrap())
}

/// The URLs of the migration role and the app role, which `selah migrate` and `selah serve` connect with.
async fn as_deployed(options: PgPoolOptions, connect: PgConnectOptions) -> (String, String) {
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
    let url_of = |role| {
        connect
            .clone()
            .username(role)
            .password(PASSWORD)
            .to_url_lossy()
            .to_string()
    };
    (url_of(MIGRATION_ROLE), url_of(APP_ROLE))
}

#[test]
fn stops_with_success_on_sigterm_and_sigint() {
    for signal in ["TERM", "INT"] {
        let mut child = serve(&[]);
        let mut stdout = BufReader::new(child.stdout.take().unwrap());
        read_until(&mut stdout, "listening");

        let killed = Command::new("kill")
            .args(["-s", signal, &child.id().to_string()])
            .status()
            .unwrap();
        assert!(killed.success());

        read_until(&mut stdout, "stopped");
        assert!(child.wait().unwrap().success(), "SIG{signal}");
    }
}

#[test]
fn fails_and_names_the_key_of_an_invalid_setting() {
    let (success, log) = exit_and_log(&[("SELAH_HTTP__ADDR", "not an address")]);
    assert!(!success);
    assert!(log.contains("\"key\":\"http.addr\""), "{log}");
}

#[test]
fn fails_and_names_the_database_url_when_it_is_not_postgresql() {
    let (success, log) = exit_and_log(&[("SELAH_DATABASE__URL", "mysql://selah@127.0.0.1/selah")]);
    assert!(!success);
    assert!(log.contains("\"key\":\"database.url\""), "{log}");
}

#[test]
fn fails_when_the_http_port_is_taken() {
    let taken = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = taken.local_addr().unwrap().to_string();
    let (success, log) = exit_and_log(&[("SELAH_HTTP__ADDR", &addr)]);
    assert!(!success);
    assert!(log.contains("\"message\":\"server stopped\""), "{log}");
}

#[sqlx::test(migrations = false)]
async fn serve_stops_and_names_the_missing_migrations(_: PgPoolOptions, connect: PgConnectOptions) {
    let url = connect.to_url_lossy().to_string();
    let (success, log) = exit_and_log(&[("SELAH_DATABASE__URL", &url)]);
    assert!(!success);
    assert!(log.contains("run selah migrate"), "{log}");
    assert!(log.contains("\"missing\":\"1_library, 2_identity\""), "{log}");
}

#[sqlx::test(migrations = false)]
async fn serve_starts_after_migrate(options: PgPoolOptions, connect: PgConnectOptions) {
    let (migration_url, app_url) = as_deployed(options, connect).await;
    let (success, log) = run_and_log(
        "migrate",
        &[
            ("SELAH_DATABASE__URL", &app_url),
            ("SELAH_DATABASE__MIGRATION_URL", &migration_url),
        ],
    );
    assert!(success, "{log}");
    assert!(log.contains("\"message\":\"migrated\""), "{log}");

    let mut child = serve(&[("SELAH_DATABASE__URL", &app_url)]);
    let mut stdout = BufReader::new(child.stdout.take().unwrap());
    read_until(&mut stdout, "listening");
    child.kill().unwrap();
    child.wait().unwrap();
}

#[test]
fn migrate_fails_and_names_the_missing_migration_url() {
    let (success, log) = run_and_log("migrate", &[]);
    assert!(!success);
    assert!(log.contains("\"key\":\"database.migration_url\""), "{log}");
}

#[test]
fn migrate_fails_when_the_database_is_unreachable() {
    let (success, log) = run_and_log("migrate", &[("SELAH_DATABASE__MIGRATION_URL", UNREACHABLE_DATABASE)]);
    assert!(!success);
    assert!(log.contains("\"message\":\"migration failed\""), "{log}");
}
