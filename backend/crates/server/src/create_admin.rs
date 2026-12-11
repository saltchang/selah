use std::path::Path;
use std::process::ExitCode;

use application::error::AppError;
use domain::identity::Email;
use infrastructure::postgres::lazy_pool;
use secrecy::ExposeSecret;

use crate::config::{self, Config};
use crate::failure::Failure;
use crate::serve::{check_migrations, identity};

/// Prints a setup link for the administrator with this email. The link holds the token in its fragment, which a
/// browser sends to no server, so no access log holds the token.
pub async fn run(config_file: Option<&Path>, email: &str) -> ExitCode {
    match setup_link(config_file, email).await {
        Ok(link) => {
            println!("{link}");
            ExitCode::SUCCESS
        }
        Err(failure) => {
            failure.log();
            ExitCode::FAILURE
        }
    }
}

async fn setup_link(config_file: Option<&Path>, email: &str) -> Result<String, Failure> {
    let config = config::load(config_file).map_err(Failure::Config)?;
    let public_url = public_url(&config)?;
    let email = Email::parse(email).map_err(|_| Failure::CreateAdmin("--email is not an email address".to_owned()))?;
    let pool = lazy_pool(config.database.url.expose_secret(), 1).map_err(Failure::invalid("database.url"))?;
    check_migrations(&pool).await?;
    let token = identity(pool)?.create_admin(&email).await.map_err(|error| {
        Failure::CreateAdmin(match error {
            AppError::Forbidden => "a member who is not an administrator has this email".to_owned(),
            other => format!("{other:?}"),
        })
    })?;
    Ok(format!("{public_url}/setup-password#token={}", token.expose()))
}

pub(crate) fn public_url(config: &Config) -> Result<&str, Failure> {
    let invalid = Failure::invalid::<&str>("http.public_url");
    let url = config.http.public_url.as_deref().ok_or_else(|| {
        invalid("selah create-admin and the sign-in link mail need the URL that members open selah at")
    })?;
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err(invalid("must start with https:// or http://"));
    }
    Ok(url.trim_end_matches('/'))
}
