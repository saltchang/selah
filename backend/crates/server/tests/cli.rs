#![expect(clippy::unwrap_used, reason = "a failed unwrap in a test helper fails the test")]

use std::io::{BufRead, BufReader};
use std::net::TcpListener;
use std::process::{Child, ChildStdout, Command, Stdio};

const UNREACHABLE_DATABASE: &str = "postgres://selah@127.0.0.1:1/selah";

fn serve(envs: &[(&str, &str)]) -> Child {
    Command::new(env!("CARGO_BIN_EXE_selah"))
        .arg("serve")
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
    let output = serve(envs).wait_with_output().unwrap();
    (output.status.success(), String::from_utf8(output.stdout).unwrap())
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
