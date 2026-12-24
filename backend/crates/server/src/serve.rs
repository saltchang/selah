use std::future::Future;
use std::net::SocketAddr;
use std::path::Path;
use std::process::ExitCode;
use std::sync::Arc;
use std::time::{Duration, SystemTime};

use api::{AppState, SecurityHeaders};
use application::identity::membership::Membership;
use application::identity::passkey::{OtherSignIns, Passkeys};
use application::identity::provider::ProviderSignIn;
use application::identity::{Identity, Mailer, SignInLinks, Totp};
use application::job::{Outcome, Worker};
use application::library::score_file::sweep_unused_files;
use axum::Router;
use domain::identity::{MfaPolicy, Provider};
use infrastructure::audit::PgAuditLog;
use infrastructure::clock::SystemClock;
use infrastructure::idempotency::delete_expired_keys;
use infrastructure::identity::{
    Argon2Hasher, OpenIdClient, OpenIdSettings, PgIdentityStore, PgMemberStore, RandomTokens, SealedTotpSecrets,
    TotpKey, WebauthnVerifier,
};
use infrastructure::job::PgJobQueue;
use infrastructure::library::PgMusicWorkRepository;
use infrastructure::library::file_store::FsScoreFileStore;
use infrastructure::library::link::PgWorkLinkRepository;
use infrastructure::library::person::PgPersonRepository;
use infrastructure::library::recent::PgRecentVersionRepository;
use infrastructure::library::score_file::PgScoreFileRepository;
use infrastructure::library::version::PgVersionRepository;
use infrastructure::mail::{SmtpMailer, SmtpSettings, SmtpTls};
use infrastructure::postgres::{PgPool, PostgresProbe, lazy_pool, pending_migrations};
use infrastructure::search::PgSearchRepository;
use secrecy::ExposeSecret;
use tokio::net::TcpListener;
use tokio::signal::unix::{SignalKind, signal};

use crate::config::{self, Config, Smtp};
use crate::failure::Failure;

/// How often the server deletes the stored files that no score file has used for 24 hours, and the expired idempotency
/// keys.
const SWEEP_INTERVAL: Duration = Duration::from_hours(1);
/// How long the worker waits before it looks for a due job again.
const WORKER_POLL: Duration = Duration::from_secs(1);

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
    warn_without_mfa(&config);
    let app = build(&config, pool.clone())?;
    tokio::spawn(sweep_every_hour(pool, store(&config)));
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
    Ok(identity_with(pool, hasher()?, MfaPolicy::Required))
}

/// The use cases share one hasher, because it limits how many passwords the server hashes at the same time.
fn hasher() -> Result<Arc<Argon2Hasher>, Failure> {
    let hasher = Argon2Hasher::new().map_err(|error| Failure::Startup(format!("{error:?}")))?;
    Ok(Arc::new(hasher))
}

fn identity_with(pool: PgPool, hasher: Arc<Argon2Hasher>, mfa: MfaPolicy) -> Identity {
    Identity::new(
        Arc::new(PgIdentityStore::new(pool.clone(), mfa)),
        Arc::new(PgAuditLog::new(pool)),
        Arc::new(RandomTokens),
        hasher,
        Arc::new(SystemClock),
    )
}

fn warn_without_mfa(config: &Config) {
    if !config.auth.require_mfa {
        tracing::warn!("auth.require_mfa is false; administrators and editors can sign in without MFA");
    }
}

const fn mfa(config: &Config) -> MfaPolicy {
    if config.auth.require_mfa {
        MfaPolicy::Required
    } else {
        MfaPolicy::Optional
    }
}

fn totp(config: &Config, pool: &PgPool) -> Result<Arc<Totp>, Failure> {
    let key = config
        .auth
        .totp_key
        .as_ref()
        .and_then(|key| TotpKey::parse(key.expose_secret()))
        .ok_or_else(|| {
            Failure::invalid("auth.totp_key")(
                "needs the 256-bit key that `selah generate-key` prints, in 64 hex digits",
            )
        })?;
    Ok(Arc::new(Totp::new(
        Arc::new(PgIdentityStore::new(pool.clone(), mfa(config))),
        Arc::new(SealedTotpSecrets::new(&key)),
        Arc::new(PgAuditLog::new(pool.clone())),
        Arc::new(RandomTokens),
        Arc::new(SystemClock),
    )))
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
        Arc::new(PgIdentityStore::new(pool.clone(), mfa(config))),
        Arc::new(PgMemberStore::new(pool.clone())),
        Arc::new(PgAuditLog::new(pool.clone())),
        Arc::new(RandomTokens),
        Arc::new(SystemClock),
    ))))
}

/// Passkeys, when `http.public_url` is set and has a domain that they can belong to.
fn passkeys(config: &Config, pool: &PgPool) -> Result<Option<Arc<Passkeys>>, Failure> {
    if config.http.public_url.is_none() {
        tracing::info!("no http.public_url; members have no passkeys");
        return Ok(None);
    }
    let public_url = config
        .http
        .public_url("passkeys")
        .map_err(Failure::invalid("http.public_url"))?;
    let Some(verifier) = WebauthnVerifier::new(public_url) else {
        tracing::info!("the host of http.public_url is not a domain; members have no passkeys");
        return Ok(None);
    };
    let store = Arc::new(PgIdentityStore::new(pool.clone(), mfa(config)));
    let others = OtherSignIns {
        sign_in_link: config.smtp.is_some(),
        google: config.auth.google.is_some(),
    };
    Ok(Some(Arc::new(Passkeys::new(
        store,
        Arc::new(verifier),
        Arc::new(PgAuditLog::new(pool.clone())),
        Arc::new(RandomTokens),
        Arc::new(SystemClock),
        others,
    ))))
}

pub(crate) fn store(config: &Config) -> Arc<FsScoreFileStore> {
    Arc::new(FsScoreFileStore::new(config.storage.dir.clone()))
}

/// Runs the sweep once an hour, starting now. A failed sweep only logs, and the next one retries.
// shortcut: a task in each server, not a job in the `job` table: the worker runs only the mail jobs and starts
// only with SMTP configured, and the table has no recurring job. Move the sweep there once the worker runs recurring
// jobs without SMTP. The sweep's row locks keep two servers from deleting one file twice.
async fn sweep_every_hour(pool: PgPool, store: Arc<FsScoreFileStore>) {
    let repository = PgScoreFileRepository::new(pool.clone());
    let mut interval = tokio::time::interval(SWEEP_INTERVAL);
    loop {
        interval.tick().await;
        match sweep_unused_files(&repository, store.as_ref(), &SystemClock).await {
            Ok(deleted) => tracing::info!(deleted, "deleted the unused score files"),
            Err(error) => tracing::warn!(?error, "deleting the unused score files failed; the next sweep retries"),
        }
        sweep_keys(&pool).await;
    }
}

async fn sweep_keys(pool: &PgPool) {
    match delete_expired_keys(pool, SystemTime::now()).await {
        Ok(deleted) => tracing::info!(deleted, "deleted the expired idempotency keys"),
        Err(error) => tracing::warn!(
            ?error,
            "deleting the expired idempotency keys failed; the next sweep retries"
        ),
    }
}

/// The mailer, when the operator configured SMTP.
fn mailer(config: &Config) -> Result<Option<Arc<SmtpMailer>>, Failure> {
    let Some(smtp) = &config.smtp else {
        tracing::info!("no SMTP configuration; members have no sign-in link, and no invitation is mailed");
        return Ok(None);
    };
    let public_url = config
        .http
        .public_url("the sign-in link and invitation mails")
        .map_err(Failure::invalid("http.public_url"))?;
    let mailer = SmtpMailer::new(smtp_settings(smtp, public_url)?).map_err(Failure::invalid("smtp"))?;
    Ok(Some(Arc::new(mailer)))
}

/// The use cases of the member list and of invitations on PostgreSQL.
fn membership(pool: &PgPool, mailer: Option<Arc<SmtpMailer>>, hasher: Arc<Argon2Hasher>) -> Arc<Membership> {
    Arc::new(Membership::new(
        Arc::new(PgMemberStore::new(pool.clone())),
        mailer.map(|mailer| mailer as Arc<dyn Mailer>),
        Arc::new(RandomTokens),
        hasher,
        Arc::new(SystemClock),
    ))
}

/// The sign-in link use cases. Starts the worker that mails the links and the invitations.
fn sign_in_links(
    config: &Config,
    pool: &PgPool,
    mailer: Arc<SmtpMailer>,
    membership: Arc<Membership>,
) -> Arc<SignInLinks> {
    let links = Arc::new(SignInLinks::new(
        Arc::new(PgIdentityStore::new(pool.clone(), mfa(config))),
        mailer,
        Arc::new(RandomTokens),
        Arc::new(SystemClock),
    ));
    let worker = Worker::new(
        Arc::new(PgJobQueue::new(pool.clone())),
        links.clone(),
        membership,
        Arc::new(SystemClock),
    );
    tokio::spawn(run_worker(worker));
    links
}

fn smtp_settings<'a>(smtp: &'a Smtp, public_url: &'a str) -> Result<SmtpSettings<'a>, Failure> {
    let credentials = match (&smtp.username, &smtp.password) {
        (Some(user), Some(password)) => Some((user.clone(), password.expose_secret().to_owned())),
        (None, None) => None,
        (Some(_), None) => return Err(Failure::invalid("smtp.password")("a user name needs a password")),
        (None, Some(_)) => return Err(Failure::invalid("smtp.username")("a password needs a user name")),
    };
    Ok(SmtpSettings {
        host: &smtp.host,
        port: smtp.port,
        tls: match smtp.tls {
            config::SmtpTls::Tls => SmtpTls::Tls,
            config::SmtpTls::Starttls => SmtpTls::StartTls,
            config::SmtpTls::None => SmtpTls::None,
        },
        credentials,
        from: &smtp.from,
        public_url,
    })
}

/// Runs due jobs until the process stops. A job that the process stops in the middle of runs again after its lease.
async fn run_worker(worker: Worker) {
    loop {
        let idle = match worker.run_next().await {
            Ok(outcome) => report(outcome),
            Err(error) => {
                tracing::warn!(error = ?error, "the worker cannot reach the job queue");
                true
            }
        };
        if idle {
            tokio::time::sleep(WORKER_POLL).await;
        }
    }
}

/// Logs the outcome, and tells whether no job was due.
fn report(outcome: Outcome) -> bool {
    match outcome {
        Outcome::Idle => return true,
        Outcome::Completed => {}
        Outcome::Retried { error, at } => {
            let retry_in_secs = at.duration_since(SystemTime::now()).unwrap_or_default().as_secs();
            tracing::warn!(error, retry_in_secs, "a background job failed; it runs again later");
        }
        Outcome::Failed { error } => {
            metrics::counter!("selah_jobs_failed_total").increment(1);
            tracing::error!(error, "a background job failed for the last time");
        }
    }
    false
}

fn build(config: &Config, pool: PgPool) -> Result<Router, Failure> {
    let totp = totp(config, &pool)?;
    let hasher = hasher()?;
    let mailer = mailer(config)?;
    let membership = membership(&pool, mailer.clone(), hasher.clone());
    let state = AppState {
        totp,
        probes: vec![Arc::new(PostgresProbe::new(pool.clone()))],
        music_works: Arc::new(PgMusicWorkRepository::new(pool.clone())),
        google: google(config, &pool)?,
        passkeys: passkeys(config, &pool)?,
        versions: Arc::new(PgVersionRepository::new(pool.clone())),
        score_files: Arc::new(PgScoreFileRepository::new(pool.clone())),
        score_store: store(config),
        people: Arc::new(PgPersonRepository::new(pool.clone())),
        search: Arc::new(PgSearchRepository::new(pool.clone())),
        links: Arc::new(PgWorkLinkRepository::new(pool.clone())),
        recent_versions: Arc::new(PgRecentVersionRepository::new(pool.clone())),
        sign_in_links: mailer.map(|mailer| sign_in_links(config, &pool, mailer, membership.clone())),
        membership,
        identity: Arc::new(identity_with(pool, hasher, mfa(config))),
        mfa: mfa(config),
        clock: Arc::new(SystemClock),
        trusted_proxies: config.http.trusted_proxies.clone().into(),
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
    axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>())
        .with_graceful_shutdown(shutdown)
        .await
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
#[expect(clippy::result_large_err, reason = "figment::Jail closures return figment::Error")]
mod tests;
