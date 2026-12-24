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
    selah(&["serve"], envs)
}

fn selah(args: &[&str], envs: &[(&str, &str)]) -> Child {
    Command::new(env!("CARGO_BIN_EXE_selah"))
        .args(args)
        .env("SELAH_HTTP__ADDR", "127.0.0.1:0")
        .env("SELAH_METRICS__ADDR", "127.0.0.1:0")
        .env("SELAH_DATABASE__URL", UNREACHABLE_DATABASE)
        .env("SELAH_AUTH__TOTP_KEY", "0f".repeat(32))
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
    run_and_log(&["serve"], envs)
}

fn run_and_log(args: &[&str], envs: &[(&str, &str)]) -> (bool, String) {
    let output = selah(args, envs).wait_with_output().unwrap();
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
fn fails_and_names_the_totp_key_and_the_command_that_creates_it() {
    for key in ["", "short"] {
        let (success, log) = exit_and_log(&[("SELAH_AUTH__TOTP_KEY", key)]);
        assert!(!success);
        assert!(log.contains("\"key\":\"auth.totp_key\""), "{log}");
        assert!(log.contains("selah generate-key"), "{log}");
    }
}

#[test]
fn generate_key_prints_a_new_key_that_serve_accepts() {
    let [first, second] = [(); 2].map(|()| run_and_log(&["generate-key"], &[]).1.trim().to_owned());
    assert_ne!(first, second);
    let mut child = serve(&[("SELAH_AUTH__TOTP_KEY", &first)]);
    read_until(&mut BufReader::new(child.stdout.take().unwrap()), "listening");
    child.kill().unwrap();
    child.wait().unwrap();
}

#[test]
fn warns_at_the_start_when_mfa_is_not_required() {
    let warning = "auth.require_mfa is false; administrators and editors can sign in without MFA";
    let taken = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = taken.local_addr().unwrap().to_string();
    let log_with =
        |require_mfa: &str| exit_and_log(&[("SELAH_HTTP__ADDR", &addr), ("SELAH_AUTH__REQUIRE_MFA", require_mfa)]).1;
    let log = log_with("false");
    let line = log.lines().find(|line| line.contains(warning)).unwrap();
    assert!(line.contains("\"level\":\"WARN\""), "{line}");
    assert!(!log_with("true").contains(warning));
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
    assert!(
        log.contains(
            "\"missing\":\"1_library, 2_identity, 3_member role, 4_library write, 5_mail, 6_external identity, 7_score file, 8_app, 9_session revocation, 10_music work details, 11_invitation, 12_version details, 13_search, 14_totp, 15_person, 16_work links, 17_lyrics, 18_passkey, 19_library create delete, 20_reauthentication, 21_score file formats, 22_recent version\""
        ),
        "{log}"
    );
}

#[sqlx::test(migrations = false)]
async fn serve_starts_after_migrate(options: PgPoolOptions, connect: PgConnectOptions) {
    let (migration_url, app_url) = as_deployed(options, connect).await;
    let (success, log) = run_and_log(
        &["migrate"],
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
    let (success, log) = run_and_log(&["migrate"], &[]);
    assert!(!success);
    assert!(log.contains("\"key\":\"database.migration_url\""), "{log}");
}

#[test]
fn migrate_fails_when_the_database_is_unreachable() {
    let (success, log) = run_and_log(&["migrate"], &[("SELAH_DATABASE__MIGRATION_URL", UNREACHABLE_DATABASE)]);
    assert!(!success);
    assert!(log.contains("\"message\":\"migration failed\""), "{log}");
}

const CREATE_ADMIN: [&str; 3] = ["create-admin", "--email", "Admin@Example.com"];
const PUBLIC_URL: (&str, &str) = ("SELAH_HTTP__PUBLIC_URL", "https://selah.example/");

async fn migrated(options: PgPoolOptions, connect: PgConnectOptions) -> String {
    let (migration_url, app_url) = as_deployed(options, connect).await;
    let (success, log) = run_and_log(
        &["migrate"],
        &[
            ("SELAH_DATABASE__URL", &app_url),
            ("SELAH_DATABASE__MIGRATION_URL", &migration_url),
        ],
    );
    assert!(success, "{log}");
    app_url
}

fn setup_token(output: &str) -> &str {
    let token = output
        .trim_end()
        .strip_prefix("https://selah.example/setup-password#token=")
        .unwrap();
    assert_eq!(token.len(), 64, "{output}");
    token
}

#[sqlx::test(migrations = false)]
async fn create_admin_prints_a_new_setup_link_each_time(options: PgPoolOptions, connect: PgConnectOptions) {
    let pool = options.clone().connect_with(connect.clone()).await.unwrap();
    let app_url = migrated(options, connect).await;
    let envs = [("SELAH_DATABASE__URL", app_url.as_str()), PUBLIC_URL];

    let (first_success, first) = run_and_log(&CREATE_ADMIN, &envs);
    let (second_success, second) = run_and_log(&CREATE_ADMIN, &envs);

    assert!(first_success && second_success, "{first}{second}");
    assert_ne!(setup_token(&first), setup_token(&second));
    let (members, unused_links, events): (i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM member WHERE email = 'admin@example.com'),
                (SELECT count(*) FROM setup_link),
                (SELECT count(*) FROM audit_event WHERE action = 'setup_link.created')",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!((members, unused_links, events), (1, 1, 2));
}

#[test]
fn create_admin_fails_and_names_the_missing_public_url() {
    let (success, log) = run_and_log(&CREATE_ADMIN, &[]);
    assert!(!success);
    assert!(log.contains("\"key\":\"http.public_url\""), "{log}");
}

#[test]
fn create_admin_fails_and_names_a_public_url_that_is_not_http() {
    let (success, log) = run_and_log(&CREATE_ADMIN, &[("SELAH_HTTP__PUBLIC_URL", "selah.example")]);
    assert!(!success);
    assert!(log.contains("\"key\":\"http.public_url\""), "{log}");
}

#[test]
fn serve_with_google_fails_and_names_the_missing_public_url() {
    let google = [
        ("SELAH_AUTH__GOOGLE__CLIENT_ID", "client"),
        ("SELAH_AUTH__GOOGLE__CLIENT_SECRET", "secret"),
    ];
    let (success, log) = exit_and_log(&google);
    assert!(!success);
    assert!(log.contains("\"key\":\"http.public_url\""), "{log}");
}

#[test]
fn create_admin_fails_on_an_invalid_email() {
    let (success, log) = run_and_log(&["create-admin", "--email", "not an email"], &[PUBLIC_URL]);
    assert!(!success);
    assert!(!log.contains("setup-password"), "{log}");
}

#[test]
fn create_admin_fails_when_the_database_is_unreachable() {
    let (success, log) = run_and_log(&CREATE_ADMIN, &[PUBLIC_URL]);
    assert!(!success);
    assert!(log.contains("\"message\":\"create-admin failed\""), "{log}");
}

#[sqlx::test(migrations = false)]
async fn create_admin_stops_and_names_the_missing_migrations(_: PgPoolOptions, connect: PgConnectOptions) {
    let url = connect.to_url_lossy().to_string();
    let (success, log) = run_and_log(&CREATE_ADMIN, &[("SELAH_DATABASE__URL", &url), PUBLIC_URL]);
    assert!(!success);
    assert!(log.contains("run selah migrate"), "{log}");
}

/// `selah check-storage` with a store under the test's target directory, after storing one file for a new version.
async fn stored_file(
    options: PgPoolOptions,
    connect: PgConnectOptions,
    name: &str,
) -> (String, std::path::PathBuf, String) {
    let pool = options.clone().connect_with(connect.clone()).await.unwrap();
    let app_url = migrated(options, connect).await;
    let dir = std::path::PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(name);
    let _ = std::fs::remove_dir_all(&dir);
    let hex = "ab".repeat(32);
    let path = dir.join("files").join("ab").join(&hex);
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(&path, b"%PDF-1.7").unwrap();
    pool.execute(sqlx::AssertSqlSafe(format!(
        "INSERT INTO stored_file (sha256, size) VALUES ('\\x{hex}', 8)"
    )))
    .await
    .unwrap();
    (app_url, path, dir.display().to_string())
}

#[sqlx::test(migrations = false)]
async fn check_storage_names_a_missing_or_changed_file(options: PgPoolOptions, connect: PgConnectOptions) {
    let (app_url, path, dir) = stored_file(options, connect, "check-storage").await;
    let envs = [
        ("SELAH_DATABASE__URL", app_url.as_str()),
        ("SELAH_STORAGE__DIR", dir.as_str()),
    ];

    // The file's content does not have the hash `ab…ab`, so the check finds it changed.
    let (success, output) = run_and_log(&["check-storage"], &envs);
    assert!(!success);
    assert!(output.contains(&format!("changed {}", path.display())), "{output}");

    std::fs::remove_file(&path).unwrap();
    let (success, output) = run_and_log(&["check-storage"], &envs);
    assert!(!success);
    assert!(output.contains(&format!("missing {}", path.display())), "{output}");
}
