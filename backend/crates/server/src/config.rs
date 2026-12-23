use std::net::{IpAddr, SocketAddr};
use std::path::{Path, PathBuf};

use figment::providers::{Env, Format, Serialized, Toml};
use figment::{Figment, Profile};
use secrecy::SecretString;
use serde::{Deserialize, Serialize};

const ENV_PREFIX: &str = "SELAH_";
const SECRET_FILE_SUFFIX: &str = "_FILE";

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Config {
    pub http: Http,
    pub metrics: Metrics,
    pub database: Database,
    pub web: Web,
    pub storage: Storage,
    /// Without it, members have no sign-in link.
    #[serde(default)]
    pub smtp: Option<Smtp>,
    pub auth: Auth,
}

/// How members sign in.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Auth {
    /// Whether administrators and editors must have MFA. Only a deployment for development or tests sets it to `false`.
    pub require_mfa: bool,
    /// The 256-bit key that encrypts the TOTP secrets, which `selah generate-key` prints. Only `selah serve` needs it.
    #[serde(default)]
    pub totp_key: Option<SecretString>,
    /// Signing in with Google, which is off until the operator configures it.
    #[serde(default)]
    pub google: Option<Google>,
}

/// The OAuth client that the operator creates in the Google Cloud console.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Google {
    pub client_id: String,
    pub client_secret: SecretString,
    /// The `OpenID` Connect issuer, which a test replaces with a mock provider.
    #[serde(default = "google_issuer")]
    pub issuer: String,
}

fn google_issuer() -> String {
    "https://accounts.google.com".to_owned()
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Http {
    pub addr: SocketAddr,
    pub hsts_include_subdomains: bool,
    /// The URL that members open selah at. The links and redirects that selah sends members to start with it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub public_url: Option<String>,
    /// The reverse proxies whose `X-Forwarded-For` the server uses as the client address. Empty by default, so the
    /// server uses the address of the connection's peer.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub trusted_proxies: Vec<IpAddr>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Metrics {
    pub addr: SocketAddr,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Database {
    pub url: SecretString,
    pub max_connections: u32,
    /// The migration role's connection URL, which only `selah migrate` reads.
    #[serde(default)]
    pub migration_url: Option<SecretString>,
}

#[derive(Serialize)]
struct DatabaseDefaults {
    max_connections: u32,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Web {
    pub dir: PathBuf,
}

/// The score file store on the local file system.
#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Storage {
    pub dir: PathBuf,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Smtp {
    pub host: String,
    pub port: u16,
    pub tls: SmtpTls,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub password: Option<SecretString>,
    /// The sender, such as `selah <selah@example.org>`.
    pub from: String,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SmtpTls {
    Tls,
    Starttls,
    /// Only for a test SMTP server on the same host.
    None,
}

#[derive(Serialize)]
struct AuthDefaults {
    require_mfa: bool,
}

#[derive(Serialize)]
struct Defaults {
    http: Http,
    metrics: Metrics,
    database: DatabaseDefaults,
    web: Web,
    storage: Storage,
    auth: AuthDefaults,
}

impl Default for Defaults {
    fn default() -> Self {
        Self {
            http: Http {
                addr: SocketAddr::from(([0, 0, 0, 0], 8080)),
                hsts_include_subdomains: false,
                public_url: None,
                trusted_proxies: Vec::new(),
            },
            metrics: Metrics {
                addr: SocketAddr::from(([0, 0, 0, 0], 9090)),
            },
            database: DatabaseDefaults { max_connections: 10 },
            web: Web {
                dir: PathBuf::from("frontend/apps/web/dist"),
            },
            storage: Storage {
                dir: PathBuf::from("data/score-files"),
            },
            auth: AuthDefaults { require_mfa: true },
        }
    }
}

impl Http {
    /// `public_url` without the trailing `/`.
    ///
    /// # Errors
    ///
    /// Returns the reason when the URL is missing or does not start with `https://` or `http://`.
    pub fn public_url(&self, needed_by: &str) -> Result<&str, String> {
        let url = self
            .public_url
            .as_deref()
            .ok_or_else(|| format!("{needed_by} needs the URL that members open selah at"))?;
        if !url.starts_with("https://") && !url.starts_with("http://") {
            return Err("must start with https:// or http://".to_owned());
        }
        Ok(url.trim_end_matches('/'))
    }
}

/// A configuration key that is missing or invalid, named the way the operator writes it.
#[derive(Debug, PartialEq, Eq)]
pub struct ConfigError {
    pub key: String,
    pub reason: String,
}

/// Loads defaults, then the optional TOML file, then `SELAH_` variables, then secret files.
///
/// # Errors
///
/// Returns the first key that is missing or invalid.
pub fn load(file: Option<&Path>) -> Result<Config, ConfigError> {
    let mut figment = Figment::from(Serialized::defaults(Defaults::default()));
    if let Some(file) = file {
        figment = figment.merge(Toml::file_exact(file));
    }
    figment = figment.merge(
        Env::prefixed(ENV_PREFIX)
            .filter(|key| !key.as_str().ends_with(SECRET_FILE_SUFFIX))
            .split("__"),
    );
    secret_files()?
        .into_iter()
        .fold(figment, |figment, (key, value)| figment.merge((key, value)))
        .extract()
        .map_err(|error| ConfigError {
            key: key_of(&error),
            reason: error.kind.to_string(),
        })
}

/// `SELAH_DATABASE__URL_FILE=/run/secrets/db` sets `database.url` to the file's content.
fn secret_files() -> Result<Vec<(String, String)>, ConfigError> {
    std::env::vars()
        .filter_map(|(name, path)| {
            let key = name.strip_prefix(ENV_PREFIX)?.strip_suffix(SECRET_FILE_SUFFIX)?;
            Some((key.to_lowercase().replace("__", "."), path))
        })
        .map(|(key, path)| match std::fs::read_to_string(&path) {
            Ok(value) => Ok((key, value.trim_end_matches(['\r', '\n']).to_owned())),
            Err(error) => Err(ConfigError {
                key,
                reason: format!("cannot read secret file: {error}"),
            }),
        })
        .collect()
}

fn key_of(error: &figment::Error) -> String {
    let mut path = error.path.clone();
    if let figment::error::Kind::MissingField(field) = &error.kind {
        path.push(field.to_string());
    }
    path.retain(|segment| segment != Profile::Default.as_str().as_str());
    path.join(".")
}

#[cfg(test)]
#[expect(clippy::result_large_err, reason = "figment::Jail closures return figment::Error")]
mod tests;
