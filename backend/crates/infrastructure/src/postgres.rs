use std::time::Duration;

use application::error::AppError;
use application::readiness::{DependencyProbe, ProbeFuture};
use sqlx::Error;
use sqlx::migrate::Migrator;
pub use sqlx::postgres::PgPool;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};

const PROBE_TIMEOUT: Duration = Duration::from_secs(1);
const UNDEFINED_TABLE: &str = "42P01";

static MIGRATOR: Migrator = sqlx::migrate!();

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
    // Starting parallel workers costs more CPU than the short queries of the server save.
    let options = options.options([("max_parallel_workers_per_gather", "0")]);
    Ok(PgPoolOptions::new()
        .max_connections(max_connections)
        .acquire_timeout(PROBE_TIMEOUT)
        .connect_lazy_with(options))
}

/// The role that a connection URL signs in as.
///
/// # Errors
///
/// Returns an error when `url` is not a PostgreSQL connection URL.
pub fn role_of(url: &str) -> Result<String, Error> {
    let options: PgConnectOptions = url.parse()?;
    Ok(options.get_username().to_owned())
}

/// Applies the migrations this release embeds, then lets `app_role` read and write rows but not change the schema.
/// In the activity log, `app_role` can only add and read rows.
///
/// `sqlx` holds an advisory lock while it migrates, so two runs never apply the same migration, and it runs each
/// migration in its own transaction.
///
/// # Errors
///
/// Returns an error when PostgreSQL is unreachable, a migration fails, or `app_role` does not exist.
pub async fn migrate(pool: &PgPool, app_role: &str) -> Result<(), Error> {
    MIGRATOR.run(pool).await?;
    let grants = sqlx::query_scalar!(
        r#"SELECT format(
            'GRANT USAGE ON SCHEMA public TO %1$I;
             GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %1$I;
             REVOKE INSERT, UPDATE, DELETE ON _sqlx_migrations FROM %1$I;
             REVOKE UPDATE, DELETE ON audit_event FROM %1$I;',
            $1::text
        ) AS "grants!""#,
        app_role,
    )
    .fetch_one(pool)
    .await?;
    sqlx::raw_sql(sqlx::AssertSqlSafe(grants)).execute(pool).await?;
    Ok(())
}

/// The embedded migrations that the database has not applied, as `<version>_<description>`.
///
/// # Errors
///
/// Returns an error when PostgreSQL does not answer.
pub async fn pending_migrations(pool: &PgPool) -> Result<Vec<String>, Error> {
    // sqlx owns this table, so the query is not checked against selah's schema at compile time.
    let applied: Vec<i64> = sqlx::query_scalar("SELECT version FROM _sqlx_migrations WHERE success")
        .fetch_all(pool)
        .await
        .or_else(|error| match &error {
            Error::Database(database) if database.code().as_deref() == Some(UNDEFINED_TABLE) => Ok(Vec::new()),
            _ => Err(error),
        })?;
    Ok(MIGRATOR
        .iter()
        .filter(|migration| !applied.contains(&migration.version))
        .map(|migration| format!("{}_{}", migration.version, migration.description))
        .collect())
}

pub(crate) fn port<T>(result: Result<T, Error>) -> Result<T, AppError> {
    result.map_err(|error| to_app_error(&error))
}

/// The count of a `LIMIT` clause.
pub(crate) fn limit(count: usize) -> Result<i64, AppError> {
    i64::try_from(count).map_err(|error| AppError::Unexpected(error.to_string()))
}

pub(crate) fn to_app_error(error: &Error) -> AppError {
    match error {
        Error::PoolTimedOut | Error::PoolClosed | Error::Io(_) | Error::Tls(_) => {
            AppError::Unavailable(error.to_string())
        }
        _ => AppError::Unexpected(error.to_string()),
    }
}

/// Passes when PostgreSQL answers and has every migration of this release.
pub struct PostgresProbe {
    pool: PgPool,
}

impl PostgresProbe {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn check(&self) -> bool {
        pending_migrations(&self.pool)
            .await
            .is_ok_and(|pending| pending.is_empty())
    }
}

impl DependencyProbe for PostgresProbe {
    fn name(&self) -> &'static str {
        "database"
    }

    fn probe(&self) -> ProbeFuture<'_> {
        Box::pin(async { tokio::time::timeout(PROBE_TIMEOUT, self.check()).await.unwrap_or(false) })
    }
}

#[cfg(test)]
mod tests;
