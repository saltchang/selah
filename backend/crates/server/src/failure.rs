use std::fmt::Display;

use crate::config::ConfigError;

/// Why a command stopped. Each variant logs one error that names what the operator fixes.
pub enum Failure {
    Config(ConfigError),
    MissingMigrations(Vec<String>),
    Migration(String),
    CreateAdmin(String),
    CheckStorage(String),
    Startup(String),
}

impl Failure {
    /// Names `key` as the invalid setting, for a value that a later check rejects.
    pub fn invalid<E: Display>(key: &'static str) -> impl Fn(E) -> Self {
        move |error| {
            Self::Config(ConfigError {
                key: key.to_owned(),
                reason: error.to_string(),
            })
        }
    }

    pub fn log(&self) {
        match self {
            Self::Config(error) => log_config(error),
            Self::MissingMigrations(missing) => log_missing(missing),
            Self::Migration(reason) => tracing::error!(reason, "migration failed"),
            Self::CreateAdmin(reason) => tracing::error!(reason, "create-admin failed"),
            Self::CheckStorage(reason) => log_check_storage(reason),
            Self::Startup(reason) => tracing::error!(reason, "server stopped"),
        }
    }
}

fn log_config(error: &ConfigError) {
    tracing::error!(key = error.key, reason = error.reason, "invalid configuration");
}

fn log_check_storage(reason: &str) {
    tracing::error!(reason, "check-storage failed");
}

fn log_missing(missing: &[String]) {
    tracing::error!(
        missing = missing.join(", "),
        "the database lacks migrations of this release; run selah migrate"
    );
}
