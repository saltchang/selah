use std::time::Duration;

use application::error::{AppError, PortFuture};
use application::identity::Mailer;
use domain::identity::{Email, Token};
use domain::shared::Locale;
use lettre::message::Mailbox;
use lettre::message::header::ContentType;
use lettre::transport::smtp::authentication::Credentials;
use lettre::{AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor};

const TIMEOUT: Duration = Duration::from_secs(10);

/// How the connection to the SMTP service is encrypted.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SmtpTls {
    /// TLS from the start of the connection, usually on port 465.
    Tls,
    /// The connection must upgrade to TLS with STARTTLS, usually on port 587.
    StartTls,
    /// No encryption, only for a test SMTP server on the same host.
    None,
}

pub struct SmtpSettings<'a> {
    pub host: &'a str,
    pub port: u16,
    pub tls: SmtpTls,
    /// The user name and the password.
    pub credentials: Option<(String, String)>,
    pub from: &'a str,
    /// The URL that members open selah at; the links in the mail start with it.
    pub public_url: &'a str,
}

pub struct SmtpMailer {
    transport: AsyncSmtpTransport<Tokio1Executor>,
    from: Mailbox,
    public_url: String,
}

impl SmtpMailer {
    /// Checks the settings without connecting, so the server starts while the SMTP service is down.
    ///
    /// # Errors
    ///
    /// Returns the reason when the host or the sender address is invalid, or when credentials would go without TLS.
    pub fn new(settings: SmtpSettings<'_>) -> Result<Self, String> {
        if settings.tls == SmtpTls::None && settings.credentials.is_some() {
            return Err("a user name and a password need TLS".to_owned());
        }
        let builder = match settings.tls {
            SmtpTls::Tls => AsyncSmtpTransport::<Tokio1Executor>::relay(settings.host),
            SmtpTls::StartTls => AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(settings.host),
            SmtpTls::None => Ok(AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(settings.host)),
        }
        .map_err(|error| error.to_string())?
        .port(settings.port)
        .timeout(Some(TIMEOUT));
        let builder = match settings.credentials {
            Some((user, password)) => builder.credentials(Credentials::new(user, password)),
            None => builder,
        };
        Ok(Self {
            transport: builder.build(),
            from: settings.from.parse().map_err(|error| format!("{error}"))?,
            public_url: settings.public_url.trim_end_matches('/').to_owned(),
        })
    }

    /// The link to `path` of the web client. The token is in the fragment, which browsers do not send to the server.
    fn link(&self, path: &str, token: &Token) -> String {
        format!("{}/{path}#token={}", self.public_url, token.expose())
    }

    async fn send(&self, to: &Email, subject: &str, text: String) -> Result<(), AppError> {
        let unexpected = |error: &dyn std::fmt::Display| AppError::Unexpected(error.to_string());
        let message = Message::builder()
            .from(self.from.clone())
            .to(to.as_str().parse().map_err(|error| unexpected(&error))?)
            .subject(subject)
            .header(ContentType::TEXT_PLAIN)
            .body(text)
            .map_err(|error| unexpected(&error))?;
        self.transport
            .send(message)
            .await
            .map(|_| ())
            .map_err(|error| refusal(&error))
    }
}

/// The SMTP service's reply can repeat the recipient's address, so of a reply the error keeps only the code.
fn refusal(error: &lettre::transport::smtp::Error) -> AppError {
    let Some(code) = error.status() else {
        if error.is_response() {
            return AppError::Unavailable("the SMTP service sent a reply that is not SMTP".to_owned());
        }
        return AppError::Unavailable(error.to_string());
    };
    if error.is_permanent() {
        return AppError::Unexpected(format!("the SMTP service refused the mail for good ({code})"));
    }
    AppError::Unavailable(format!("the SMTP service did not take the mail ({code})"))
}

// shortcut: the mail holds the zh-Hant-TW and the English text, because selah does not store a member's locale yet.
fn sign_in_link_text(link: &str) -> String {
    format!(
        "請在 10 分鐘內，用要求登入連結的瀏覽器開啟下面的連結，登入 selah。這個連結只能用一次。\n\
         {link}\n\
         你沒有要求登入連結時，請忽略這封信。\n\
         \n\
         Open the link below within 10 minutes, in the browser that asked for it, to sign in to selah. The link works once.\n\
         {link}\n\
         If you did not ask for a sign-in link, ignore this email.\n"
    )
}

fn invitation_text(locale: Locale, link: &str) -> (&'static str, String) {
    match locale {
        Locale::ZhHantTw => (
            "selah 邀請",
            format!(
                "管理者邀請你加入 selah。請在 7 天內開啟下面的連結，建立你的帳號。這個連結只能用一次。\n\
                 {link}\n\
                 你不認識寄件者時，請忽略這封信。\n"
            ),
        ),
        Locale::En => (
            "selah invitation",
            format!(
                "An administrator invited you to selah. Open the link below within 7 days to create your account. The link works once.\n\
                 {link}\n\
                 If you do not know the sender, ignore this email.\n"
            ),
        ),
    }
}

impl Mailer for SmtpMailer {
    fn send_sign_in_link<'a>(&'a self, to: &'a Email, link: &'a Token) -> PortFuture<'a, ()> {
        let text = sign_in_link_text(&self.link("sign-in-link", link));
        Box::pin(self.send(to, "selah 登入連結 | selah sign-in link", text))
    }

    fn send_invitation<'a>(&'a self, to: &'a Email, link: &'a Token, locale: Locale) -> PortFuture<'a, ()> {
        let link = self.link("invitation", link);
        let (subject, text) = invitation_text(locale, &link);
        Box::pin(self.send(to, subject, text))
    }
}

#[cfg(test)]
mod tests;
