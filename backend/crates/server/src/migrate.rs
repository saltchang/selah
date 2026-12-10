use std::path::Path;
use std::process::ExitCode;

use infrastructure::postgres::{lazy_pool, migrate, role_of};
use secrecy::ExposeSecret;

use crate::config::{self, ConfigError};
use crate::failure::Failure;

/// Applies the migrations as the migration role, then grants the role of `database.url` access to the rows.
pub async fn run(config_file: Option<&Path>) -> ExitCode {
    match apply(config_file).await {
        Ok(()) => {
            tracing::info!("migrated");
            ExitCode::SUCCESS
        }
        Err(failure) => {
            failure.log();
            ExitCode::FAILURE
        }
    }
}

async fn apply(config_file: Option<&Path>) -> Result<(), Failure> {
    let config = config::load(config_file).map_err(Failure::Config)?;
    let migration_url = config.database.migration_url.ok_or_else(|| {
        Failure::Config(ConfigError {
            key: "database.migration_url".to_owned(),
            reason: "selah migrate needs the migration role's connection URL".to_owned(),
        })
    })?;
    let app_role = role_of(config.database.url.expose_secret()).map_err(Failure::invalid("database.url"))?;
    let pool = lazy_pool(migration_url.expose_secret(), 1).map_err(Failure::invalid("database.migration_url"))?;
    migrate(&pool, &app_role)
        .await
        .map_err(|error| Failure::Migration(error.to_string()))
}
