use std::path::Path;
use std::process::ExitCode;

use application::library::score_file::{StoredState, check_storage};
use infrastructure::library::score_file::PgScoreFileRepository;
use infrastructure::postgres::lazy_pool;
use secrecy::ExposeSecret;

use crate::config;
use crate::failure::Failure;
use crate::serve::{check_migrations, store};

/// Prints one line for each score file that the store lacks or whose content no longer has its hash, and fails when
/// it prints any.
pub async fn run(config_file: Option<&Path>) -> ExitCode {
    match broken_files(config_file).await {
        Ok(lines) if lines.is_empty() => {
            tracing::info!("every stored file is present and intact");
            ExitCode::SUCCESS
        }
        Ok(lines) => {
            for line in &lines {
                println!("{line}");
            }
            tracing::error!(count = lines.len(), "stored files are missing or changed");
            ExitCode::FAILURE
        }
        Err(failure) => {
            failure.log();
            ExitCode::FAILURE
        }
    }
}

async fn broken_files(config_file: Option<&Path>) -> Result<Vec<String>, Failure> {
    let config = config::load(config_file).map_err(Failure::Config)?;
    let pool = lazy_pool(config.database.url.expose_secret(), 1).map_err(Failure::invalid("database.url"))?;
    check_migrations(&pool).await?;
    let store = store(&config);
    let broken = check_storage(&PgScoreFileRepository::new(pool), store.as_ref())
        .await
        .map_err(|error| Failure::CheckStorage(format!("{error:?}")))?;
    Ok(broken
        .into_iter()
        .map(|(hash, state)| {
            let state = match state {
                StoredState::Missing => "missing",
                StoredState::Changed | StoredState::Intact => "changed",
            };
            format!("{state} {}", store.path_of(hash).display())
        })
        .collect())
}
