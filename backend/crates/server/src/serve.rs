use std::future::Future;
use std::path::Path;
use std::process::ExitCode;
use std::sync::Arc;

use api::{AppState, SecurityHeaders, WebClient};
use axum::Router;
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
        probes: vec![Arc::new(PostgresProbe::new(pool))],
    };
    let headers = SecurityHeaders {
        hsts_include_subdomains: config.http.hsts_include_subdomains,
    };
    Ok(api::router(
        state,
        &WebClient {
            dir: config.web.dir.clone(),
        },
        &headers,
    ))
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
mod tests {
    use std::time::Duration;

    use axum::routing::get;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    use super::*;

    #[tokio::test]
    async fn finishes_the_request_in_progress_before_stopping() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let app = Router::new().route(
            "/slow",
            get(|| async {
                tokio::time::sleep(Duration::from_millis(500)).await;
                "done"
            }),
        );
        let (stop, stopped) = tokio::sync::oneshot::channel::<()>();
        let server = tokio::spawn(serve(listener, app, async {
            stopped.await.ok();
        }));

        let mut stream = tokio::net::TcpStream::connect(addr).await.unwrap();
        stream
            .write_all(b"GET /slow HTTP/1.1\r\nHost: selah\r\nConnection: close\r\n\r\n")
            .await
            .unwrap();
        tokio::time::sleep(Duration::from_millis(100)).await;
        stop.send(()).unwrap();

        let mut response = String::new();
        stream.read_to_string(&mut response).await.unwrap();
        assert!(response.starts_with("HTTP/1.1 200"), "{response}");
        assert!(response.ends_with("done"), "{response}");
        server.await.unwrap().unwrap();
        assert!(tokio::net::TcpStream::connect(addr).await.is_err());
    }
}
