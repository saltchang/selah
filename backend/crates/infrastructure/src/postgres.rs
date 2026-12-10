use std::time::Duration;

use application::readiness::{DependencyProbe, ProbeFuture};
use sqlx::postgres::{PgConnectOptions, PgPool, PgPoolOptions};
use sqlx::{Connection, Error};

const PROBE_TIMEOUT: Duration = Duration::from_secs(1);

/// Builds the pool without connecting, so the server starts while PostgreSQL is down.
///
/// # Errors
///
/// Returns an error when `url` is not a PostgreSQL connection URL.
pub fn lazy_pool(url: &str, max_connections: u32) -> Result<PgPool, Error> {
    if !(url.starts_with("postgres://") || url.starts_with("postgresql://")) {
        return Err(Error::Configuration(
            "the URL scheme must be postgres or postgresql".into(),
        ));
    }
    let options: PgConnectOptions = url.parse()?;
    Ok(PgPoolOptions::new()
        .max_connections(max_connections)
        .acquire_timeout(PROBE_TIMEOUT)
        .connect_lazy_with(options))
}

pub struct PostgresProbe {
    pool: PgPool,
}

impl PostgresProbe {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn ping(&self) -> bool {
        match self.pool.acquire().await {
            Ok(mut connection) => connection.ping().await.is_ok(),
            Err(_) => false,
        }
    }
}

impl DependencyProbe for PostgresProbe {
    fn name(&self) -> &'static str {
        "database"
    }

    fn probe(&self) -> ProbeFuture<'_> {
        Box::pin(async { tokio::time::timeout(PROBE_TIMEOUT, self.ping()).await.unwrap_or(false) })
    }
}

#[cfg(test)]
mod tests;
