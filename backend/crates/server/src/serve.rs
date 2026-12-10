use std::future::Future;
use std::path::Path;
use std::process::ExitCode;
use std::sync::Arc;

use api::{AppState, SecurityHeaders};
use axum::Router;
use infrastructure::library::PgMusicWorkRepository;
use infrastructure::postgres::{PgPool, PostgresProbe, lazy_pool, pending_migrations};
use secrecy::ExposeSecret;
use tokio::net::TcpListener;

use crate::config::{self, Config};
use crate::failure::Failure;

pub async fn run(config_file: Option<&Path>) -> ExitCode {
    match start(config_file).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(failure) => {
            failure.log();
            ExitCode::FAILURE
        }
    }
}

async fn start(config_file: Option<&Path>) -> Result<(), Failure> {
    let config = config::load(config_file).map_err(Failure::Config)?;
    let pool = lazy_pool(config.database.url.expose_secret(), config.database.max_connections)
        .map_err(Failure::invalid("database.url"))?;
    check_migrations(&pool).await?;
    let app = build(&config, pool);
    crate::metrics::install(config.metrics.addr).map_err(|error| Failure::Startup(error.to_string()))?;
    let listener = TcpListener::bind(config.http.addr)
        .await
        .map_err(|error| Failure::Startup(error.to_string()))?;
    tracing::info!(addr = %config.http.addr, metrics_addr = %config.metrics.addr, "listening");
    serve(listener, app, shutdown_signal())
        .await
        .map_err(|error| Failure::Startup(error.to_string()))?;
    tracing::info!("stopped");
    Ok(())
}

/// Stops when PostgreSQL answers and lacks a migration. When it does not answer, the server starts and readiness
/// fails until it does.
async fn check_migrations(pool: &PgPool) -> Result<(), Failure> {
    match pending_migrations(pool).await {
        Ok(missing) if !missing.is_empty() => Err(Failure::MissingMigrations(missing)),
        Ok(_) => Ok(()),
        Err(error) => {
            tracing::warn!(%error, "cannot check the migrations; readiness fails until the database answers");
            Ok(())
        }
    }
}

fn build(config: &Config, pool: PgPool) -> Router {
    let state = AppState {
        probes: vec![Arc::new(PostgresProbe::new(pool.clone()))],
        music_works: Arc::new(PgMusicWorkRepository::new(pool)),
    };
    let headers = SecurityHeaders {
        hsts_include_subdomains: config.http.hsts_include_subdomains,
    };
    api::router(state, &config.web.dir, &headers)
}

/// Stops accepting connections once `shutdown` resolves, then finishes the requests in progress.
///
/// # Errors
///
/// Returns an error when accepting connections fails.
pub async fn serve(
    listener: TcpListener,
    app: Router,
    shutdown: impl Future<Output = ()> + Send + 'static,
) -> std::io::Result<()> {
    axum::serve(listener, app).with_graceful_shutdown(shutdown).await
}

async fn shutdown_signal() {
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut signal) => {
                signal.recv().await;
            }
            Err(error) => {
                tracing::error!(%error, "cannot listen for the termination signal");
                std::future::pending::<()>().await;
            }
        }
    };
    tokio::select! {
        () = terminate => {}
        _ = tokio::signal::ctrl_c() => {}
    }
    tracing::info!("shutting down after the requests in progress");
}

#[cfg(test)]
mod tests;
