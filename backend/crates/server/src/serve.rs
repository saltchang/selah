use std::future::Future;
use std::path::Path;
use std::process::ExitCode;
use std::sync::Arc;

use api::{AppState, SecurityHeaders};
use application::identity::Identity;
use application::identity::provider::ProviderSignIn;
use axum::Router;
use domain::identity::Provider;
use infrastructure::audit::PgAuditLog;
use infrastructure::clock::SystemClock;
use infrastructure::identity::{Argon2Hasher, OpenIdClient, OpenIdSettings, PgIdentityStore, RandomTokens};
use infrastructure::library::PgMusicWorkRepository;
use infrastructure::postgres::{PgPool, PostgresProbe, lazy_pool, pending_migrations};
use secrecy::ExposeSecret;
use tokio::net::TcpListener;
use tokio::signal::unix::{SignalKind, signal};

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
    let app = build(&config, pool)?;
    crate::metrics::install(config.metrics.addr).map_err(|error| Failure::Startup(error.to_string()))?;
    let listener = TcpListener::bind(config.http.addr)
        .await
        .map_err(|error| Failure::Startup(error.to_string()))?;
    let shutdown = shutdown_signal().map_err(|error| Failure::Startup(error.to_string()))?;
    tracing::info!(addr = %config.http.addr, metrics_addr = %config.metrics.addr, "listening");
    serve(listener, app, shutdown)
        .await
        .map_err(|error| Failure::Startup(error.to_string()))?;
    tracing::info!("stopped");
    Ok(())
}

/// Stops when PostgreSQL answers and lacks a migration. When it does not answer, the server starts and readiness
/// fails until it does.
pub(crate) async fn check_migrations(pool: &PgPool) -> Result<(), Failure> {
    match pending_migrations(pool).await {
        Ok(missing) if !missing.is_empty() => Err(Failure::MissingMigrations(missing)),
        Ok(_) => Ok(()),
        Err(error) => {
            tracing::warn!(%error, "cannot check the migrations; readiness fails until the database answers");
            Ok(())
        }
    }
}

/// The identity use cases on PostgreSQL, Argon2id and the system clock.
///
/// # Errors
///
/// Returns an error when Argon2id cannot hash.
pub fn identity(pool: PgPool) -> Result<Identity, Failure> {
    let hasher = Argon2Hasher::new().map_err(|error| Failure::Startup(format!("{error:?}")))?;
    Ok(Identity::new(
        Arc::new(PgIdentityStore::new(pool.clone())),
        Arc::new(PgAuditLog::new(pool)),
        Arc::new(RandomTokens),
        Arc::new(hasher),
        Arc::new(SystemClock),
    ))
}

/// Signing in with Google, when `auth.google` is set. Google sends the browser back to the callback under
/// `http.public_url`.
fn google(config: &Config, pool: &PgPool) -> Result<Option<Arc<ProviderSignIn>>, Failure> {
    let Some(google) = &config.auth.google else {
        return Ok(None);
    };
    let public_url = config
        .http
        .public_url("signing in with Google")
        .map_err(Failure::invalid("http.public_url"))?;
    let client = OpenIdClient::new(OpenIdSettings {
        issuer: google.issuer.trim_end_matches('/').to_owned(),
        client_id: google.client_id.clone(),
        client_secret: google.client_secret.expose_secret().to_owned(),
        redirect_uri: format!("{public_url}/api/v1/sign-in/google/callback"),
    })
    .map_err(|error| Failure::Startup(format!("{error:?}")))?;
    Ok(Some(Arc::new(ProviderSignIn::new(
        Provider::Google,
        Arc::new(client),
        Arc::new(PgIdentityStore::new(pool.clone())),
        Arc::new(PgAuditLog::new(pool.clone())),
        Arc::new(RandomTokens),
        Arc::new(SystemClock),
    ))))
}

fn build(config: &Config, pool: PgPool) -> Result<Router, Failure> {
    let state = AppState {
        probes: vec![Arc::new(PostgresProbe::new(pool.clone()))],
        music_works: Arc::new(PgMusicWorkRepository::new(pool.clone())),
        google: google(config, &pool)?,
        identity: Arc::new(identity(pool)?),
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

/// Resolves on SIGTERM or SIGINT. Registers both handlers before it returns, so a signal that arrives after the
/// "listening" log never ends the process by the default action.
fn shutdown_signal() -> std::io::Result<impl Future<Output = ()> + Send + 'static> {
    let mut terminate = signal(SignalKind::terminate())?;
    let mut interrupt = signal(SignalKind::interrupt())?;
    Ok(async move {
        tokio::select! {
            _ = terminate.recv() => {}
            _ = interrupt.recv() => {}
        }
        tracing::info!("shutting down after the requests in progress");
    })
}

#[cfg(test)]
mod tests;
