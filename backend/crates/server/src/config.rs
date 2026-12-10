use std::net::SocketAddr;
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
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Http {
    pub addr: SocketAddr,
    pub hsts_include_subdomains: bool,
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

#[derive(Serialize)]
struct Defaults {
    http: Http,
    metrics: Metrics,
    database: DatabaseDefaults,
    web: Web,
}

impl Default for Defaults {
    fn default() -> Self {
        Self {
            http: Http {
                addr: SocketAddr::from(([0, 0, 0, 0], 8080)),
                hsts_include_subdomains: false,
            },
            metrics: Metrics {
                addr: SocketAddr::from(([0, 0, 0, 0], 9090)),
            },
            database: DatabaseDefaults { max_connections: 10 },
            web: Web {
                dir: PathBuf::from("frontend/apps/web/dist"),
            },
        }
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
mod tests {
    use secrecy::ExposeSecret;

    use super::*;

    #[test]
    fn names_the_missing_key() {
        figment::Jail::expect_with(|_| {
            let error = load(None).unwrap_err();
            assert_eq!(error.key, "database.url");
            Ok(())
        });
    }

    #[test]
    fn names_the_invalid_key() {
        figment::Jail::expect_with(|jail| {
            jail.set_env("SELAH_DATABASE__URL", "postgres://localhost/selah");
            jail.set_env("SELAH_HTTP__ADDR", "not an address");
            assert_eq!(load(None).unwrap_err().key, "http.addr");
            Ok(())
        });
    }

    #[test]
    fn environment_overrides_the_file() {
        figment::Jail::expect_with(|jail| {
            jail.create_file(
                "selah.toml",
                "[database]\nurl = \"postgres://file/selah\"\nmax_connections = 3\n",
            )?;
            jail.set_env("SELAH_DATABASE__URL", "postgres://env/selah");
            let config = load(Some(Path::new("selah.toml"))).unwrap();
            assert_eq!(config.database.url.expose_secret(), "postgres://env/selah");
            assert_eq!(config.database.max_connections, 3);
            Ok(())
        });
    }

    #[test]
    fn reads_a_secret_from_a_file() {
        figment::Jail::expect_with(|jail| {
            jail.create_file("db-url", "postgres://secret/selah\n")?;
            jail.set_env("SELAH_DATABASE__URL", "postgres://env/selah");
            jail.set_env("SELAH_DATABASE__URL_FILE", "db-url");
            let config = load(None).unwrap();
            assert_eq!(config.database.url.expose_secret(), "postgres://secret/selah");
            Ok(())
        });
    }

    #[test]
    fn names_the_key_of_an_unreadable_secret_file() {
        figment::Jail::expect_with(|jail| {
            jail.set_env("SELAH_DATABASE__URL_FILE", "missing");
            assert_eq!(load(None).unwrap_err().key, "database.url");
            Ok(())
        });
    }

    #[test]
    fn debug_output_hides_the_database_url() {
        figment::Jail::expect_with(|jail| {
            jail.set_env("SELAH_DATABASE__URL", "postgres://selah:hunter2@db/selah");
            let config = load(None).unwrap();
            assert!(!format!("{config:?}").contains("hunter2"));
            Ok(())
        });
    }
}
