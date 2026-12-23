use std::time::Duration;

use axum::routing::get;
use secrecy::SecretString;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use super::*;

#[tokio::test]
async fn finishes_the_request_in_progress_before_stopping() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let app = Router::new().route(
        "/slow",
        get(|| async {
            tokio::time::sleep(Duration::from_millis(500)).await;
            "done"
        }),
    );
    let (stop, stopped) = tokio::sync::oneshot::channel::<()>();
    let server = tokio::spawn(serve(listener, app, async {
        stopped.await.ok();
    }));

    let mut stream = tokio::net::TcpStream::connect(addr).await.unwrap();
    stream
        .write_all(b"GET /slow HTTP/1.1\r\nHost: selah\r\nConnection: close\r\n\r\n")
        .await
        .unwrap();
    tokio::time::sleep(Duration::from_millis(100)).await;
    stop.send(()).unwrap();

    let mut response = String::new();
    stream.read_to_string(&mut response).await.unwrap();
    assert!(response.starts_with("HTTP/1.1 200"), "{response}");
    assert!(response.ends_with("done"), "{response}");
    server.await.unwrap().unwrap();
    assert!(tokio::net::TcpStream::connect(addr).await.is_err());
}

fn smtp(username: Option<&str>, password: Option<&str>) -> Smtp {
    Smtp {
        host: "smtp.example.org".to_owned(),
        port: 587,
        tls: config::SmtpTls::Starttls,
        username: username.map(str::to_owned),
        password: password.map(SecretString::from),
        from: "selah@example.org".to_owned(),
    }
}

fn invalid_key(result: Result<SmtpSettings<'_>, Failure>) -> Option<String> {
    match result {
        Err(Failure::Config(error)) => Some(error.key),
        _ => None,
    }
}

#[test]
fn smtp_credentials_need_both_the_user_name_and_the_password() {
    let url = "https://selah.example.org";
    assert_eq!(
        invalid_key(smtp_settings(&smtp(Some("selah"), None), url)).as_deref(),
        Some("smtp.password")
    );
    assert_eq!(
        invalid_key(smtp_settings(&smtp(None, Some("secret")), url)).as_deref(),
        Some("smtp.username")
    );
    let both = smtp(Some("selah"), Some("secret"));
    let settings = smtp_settings(&both, url).ok().unwrap();
    assert_eq!(settings.credentials, Some(("selah".to_owned(), "secret".to_owned())));
    let neither = smtp(None, None);
    assert_eq!(smtp_settings(&neither, url).ok().unwrap().credentials, None);
}

#[test]
fn the_worker_waits_only_when_no_job_was_due() {
    assert!(report(Outcome::Idle));
    assert!(!report(Outcome::Completed));
    let retried = Outcome::Retried {
        error: "unavailable".to_owned(),
        at: SystemTime::now(),
    };
    assert!(!report(retried));
    assert!(!report(Outcome::Failed {
        error: "refused".to_owned()
    }));
}

#[test]
fn mails_only_with_an_smtp_configuration() {
    figment::Jail::expect_with(|jail| {
        let url = "postgres://127.0.0.1:1/selah";
        jail.set_env("SELAH_DATABASE__URL", url);
        assert!(mailer(&config::load(None).unwrap()).ok().unwrap().is_none());
        jail.set_env("SELAH_HTTP__PUBLIC_URL", "https://selah.example.org");
        jail.set_env("SELAH_SMTP__HOST", "127.0.0.1");
        jail.set_env("SELAH_SMTP__PORT", "1");
        jail.set_env("SELAH_SMTP__TLS", "none");
        jail.set_env("SELAH_SMTP__FROM", "selah <selah@example.org>");
        assert!(mailer(&config::load(None).unwrap()).ok().unwrap().is_some());
        Ok(())
    });
}

#[tokio::test]
async fn offers_passkeys_only_when_the_public_url_has_a_domain() {
    let pool = lazy_pool("postgres://127.0.0.1:1/selah", 1).unwrap();
    figment::Jail::expect_with(|jail| {
        jail.set_env("SELAH_DATABASE__URL", "postgres://127.0.0.1:1/selah");
        assert!(passkeys(&config::load(None).unwrap(), &pool).ok().unwrap().is_none());
        for (url, is_offered) in [
            ("https://selah.example.org", true),
            ("http://localhost:8080", true),
            ("http://127.0.0.1:8080", false),
        ] {
            jail.set_env("SELAH_HTTP__PUBLIC_URL", url);
            let offered = passkeys(&config::load(None).unwrap(), &pool).ok().unwrap();
            assert_eq!(offered.is_some(), is_offered, "{url}");
        }
        Ok(())
    });
}
