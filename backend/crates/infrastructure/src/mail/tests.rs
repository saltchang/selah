use std::sync::{Arc, Mutex};

use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;

use super::*;

/// Accepts SMTP sessions on a free port and keeps each message. With a `refusal`, it refuses every message with it.
async fn fake_smtp_server(refusal: Option<&'static [u8]>) -> (u16, Arc<Mutex<Vec<String>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let messages = Arc::new(Mutex::new(Vec::new()));
    let kept = messages.clone();
    tokio::spawn(async move {
        while let Ok((stream, _)) = listener.accept().await {
            serve(stream, refusal, &kept).await;
        }
    });
    (port, messages)
}

/// Decodes one line of a quoted-printable body, enough for the ASCII text the tests read.
fn quoted_printable_decoded(line: &str) -> String {
    match line.strip_suffix('=') {
        Some(soft_break) => soft_break.replace("=3D", "="),
        None => format!("{}\n", line.replace("=3D", "=")),
    }
}

async fn serve(stream: tokio::net::TcpStream, refusal: Option<&'static [u8]>, kept: &Mutex<Vec<String>>) {
    let (reader, mut writer) = stream.into_split();
    let mut lines = BufReader::new(reader).lines();
    writer.write_all(b"220 fake\r\n").await.unwrap();
    let mut message: Option<String> = None;
    while let Ok(Some(line)) = lines.next_line().await {
        if let Some(reply) = reply(&mut message, &line, refusal, kept) {
            writer.write_all(reply).await.unwrap();
        }
    }
}

/// The reply to one line of an SMTP session, or none for a line of a message.
fn reply(
    message: &mut Option<String>,
    line: &str,
    refusal: Option<&'static [u8]>,
    kept: &Mutex<Vec<String>>,
) -> Option<&'static [u8]> {
    match (message.as_mut(), line) {
        (Some(_), ".") if refusal.is_some() => {
            *message = None;
            refusal
        }
        (Some(_), ".") => {
            kept.lock().unwrap().extend(message.take());
            Some(b"250 kept\r\n")
        }
        (Some(text), _) => {
            text.push_str(&quoted_printable_decoded(line));
            None
        }
        (None, "DATA") => {
            *message = Some(String::new());
            Some(b"354 go on\r\n")
        }
        (None, "QUIT") => Some(b"221 bye\r\n"),
        _ => Some(b"250 ok\r\n"),
    }
}

fn mailer(port: u16) -> SmtpMailer {
    SmtpMailer::new(SmtpSettings {
        host: "127.0.0.1",
        port,
        tls: SmtpTls::None,
        credentials: None,
        from: "selah <selah@example.org>",
        public_url: "https://selah.example.org/",
    })
    .unwrap()
}

fn token() -> Token {
    Token::parse("ab".repeat(32)).unwrap()
}

fn member() -> Email {
    Email::parse("member@example.org").unwrap()
}

#[tokio::test]
async fn the_mail_holds_the_sign_in_link_once_in_each_language() {
    let (port, messages) = fake_smtp_server(None).await;

    mailer(port).send_sign_in_link(&member(), &token()).await.unwrap();

    let messages = messages.lock().unwrap();
    let link = format!("https://selah.example.org/sign-in-link#token={}", "ab".repeat(32));
    assert_eq!(messages.len(), 1);
    assert_eq!(messages[0].matches(&link).count(), 2, "{}", messages[0]);
    assert!(messages[0].contains("To: member@example.org"), "{}", messages[0]);
    assert!(
        messages[0].contains("From: selah <selah@example.org>"),
        "{}",
        messages[0]
    );
    assert!(messages[0].contains("within 10 minutes"), "{}", messages[0]);
}

#[tokio::test]
async fn the_invitation_mail_holds_the_link_in_the_language_of_the_church() {
    let (port, messages) = fake_smtp_server(None).await;
    let link = format!("https://selah.example.org/invitation#token={}", "ab".repeat(32));

    for locale in [Locale::En, Locale::ZhHantTw] {
        mailer(port).send_invitation(&member(), &token(), locale).await.unwrap();
    }

    let messages = messages.lock().unwrap();
    let [english, chinese] = messages.as_slice() else {
        panic!("{messages:?}");
    };
    assert_eq!(english.matches(&link).count(), 1, "{english}");
    assert!(english.contains("Subject: selah invitation"), "{english}");
    assert!(english.contains("within 7 days"), "{english}");
    assert!(!chinese.contains("within 7 days"), "{chinese}");
}

#[tokio::test]
async fn a_message_refused_for_now_is_unavailable_and_the_error_holds_no_email() {
    let (port, _) = fake_smtp_server(Some(b"451 4.2.0 <member@example.org>: try again later\r\n")).await;

    let sent = mailer(port).send_sign_in_link(&member(), &token()).await;

    let Err(AppError::Unavailable(error)) = sent else {
        panic!("{sent:?}");
    };
    assert!(error.contains("451") && !error.contains("member@"), "{error}");
}

#[tokio::test]
async fn a_message_refused_for_good_is_unexpected_and_the_error_holds_no_email() {
    let (port, _) = fake_smtp_server(Some(b"550 5.1.1 <member@example.org>: Recipient address rejected\r\n")).await;

    let sent = mailer(port).send_sign_in_link(&member(), &token()).await;

    let Err(AppError::Unexpected(error)) = sent else {
        panic!("{sent:?}");
    };
    assert!(error.contains("550") && !error.contains("member@"), "{error}");
}

#[tokio::test]
async fn an_smtp_service_that_does_not_answer_is_unavailable() {
    let unused_port = TcpListener::bind("127.0.0.1:0")
        .await
        .unwrap()
        .local_addr()
        .unwrap()
        .port();

    let sent = mailer(unused_port).send_sign_in_link(&member(), &token()).await;

    assert!(matches!(sent, Err(AppError::Unavailable(_))), "{sent:?}");
}

#[test]
fn an_invalid_sender_is_refused_before_any_connection() {
    let settings = SmtpSettings {
        from: "not an address",
        ..mailer_settings()
    };

    assert!(SmtpMailer::new(settings).is_err());
}

#[test]
fn credentials_without_tls_are_refused() {
    let settings = SmtpSettings {
        tls: SmtpTls::None,
        credentials: Some(("selah".to_owned(), "secret".to_owned())),
        ..mailer_settings()
    };

    assert!(SmtpMailer::new(settings).is_err());
}

#[test]
fn each_tls_mode_and_credentials_with_tls_are_accepted() {
    for tls in [SmtpTls::Tls, SmtpTls::StartTls] {
        let settings = SmtpSettings {
            tls,
            credentials: Some(("selah".to_owned(), "secret".to_owned())),
            ..mailer_settings()
        };
        assert!(SmtpMailer::new(settings).is_ok(), "{tls:?}");
    }
}

fn mailer_settings() -> SmtpSettings<'static> {
    SmtpSettings {
        host: "smtp.example.org",
        port: 587,
        tls: SmtpTls::StartTls,
        credentials: None,
        from: "selah@example.org",
        public_url: "https://selah.example.org",
    }
}

#[tokio::test]
async fn an_unreadable_reply_is_unavailable_and_the_error_holds_no_email() {
    let (port, _) = fake_smtp_server(Some(b"oops <member@example.org> is not a reply\r\n")).await;

    let sent = mailer(port).send_sign_in_link(&member(), &token()).await;

    let Err(AppError::Unavailable(error)) = sent else {
        panic!("{sent:?}");
    };
    assert!(!error.contains("member@"), "{error}");
}
