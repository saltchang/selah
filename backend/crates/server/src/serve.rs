use std::future::Future;
use std::path::Path;
use std::process::ExitCode;
use std::sync::Arc;

use api::{AppState, SecurityHeaders};
use axum::Router;
use infrastructure::library::PgMusicWorkRepository;
use infrastructure::postgres::{PostgresProbe, lazy_pool};
use secrecy::ExposeSecret;
use tokio::net::TcpListener;

use crate::config::{self, Config, ConfigError};

pub async fn run(config_file: Option<&Path>) -> ExitCode {
    match start(config_file).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(failure) => {
            failure.log();
            ExitCode::FAILURE
        }
    }
}

enum Failure {
    Config(ConfigError),
    Startup(String),
}

impl Failure {
    fn log(&self) {
        match self {
            Self::Config(error) => tracing::error!(key = error.key, reason = error.reason, "invalid configuration"),
            Self::Startup(reason) => tracing::error!(reason, "server stopped"),
        }
    }
}

async fn start(config_file: Option<&Path>) -> Result<(), Failure> {
    let config = config::load(config_file).map_err(Failure::Config)?;
    let app = build(&config)?;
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

fn build(config: &Config) -> Result<Router, Failure> {
    let pool = lazy_pool(config.database.url.expose_secret(), config.database.max_connections).map_err(|error| {
        Failure::Config(ConfigError {
            key: "database.url".to_owned(),
            reason: error.to_string(),
        })
    })?;
    let state = AppState {
        probes: vec![Arc::new(PostgresProbe::new(pool.clone()))],
        music_works: Arc::new(PgMusicWorkRepository::new(pool)),
    };
    let headers = SecurityHeaders {
        hsts_include_subdomains: config.http.hsts_include_subdomains,
    };
    Ok(api::router(state, &config.web.dir, &headers))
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
