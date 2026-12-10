use std::sync::Arc;

use application::error::{AppError, PortFuture};
use application::identity::PasswordHasher;
use argon2::Argon2;
use argon2::password_hash::phc::PasswordHash;
use argon2::password_hash::{PasswordHasher as _, PasswordVerifier as _};
use domain::identity::Password;
use tokio::sync::Semaphore;

/// Each hash uses 19 MiB, so 4 at once stay far below the API server's 256 MiB.
const MAX_CONCURRENT_HASHES: usize = 4;

/// Argon2id with the parameters of docs/architecture/decisions.md: 19 MiB, 2 passes, 1 lane. Hashes on a blocking
/// thread, at most 4 at once, so a burst of sign-ins does not fill the async runtime or the memory.
pub struct Argon2Hasher {
    permits: Arc<Semaphore>,
    /// The hash that `verify` checks when the email has no password hash.
    decoy: String,
}

impl Argon2Hasher {
    /// # Errors
    ///
    /// Returns an error when Argon2id cannot hash, which no input of this function causes.
    pub fn new() -> Result<Self, AppError> {
        Ok(Self {
            permits: Arc::new(Semaphore::new(MAX_CONCURRENT_HASHES)),
            decoy: hash(b"a decoy that no password matches")?,
        })
    }

    async fn blocking<T: Send + 'static>(
        &self,
        work: impl FnOnce() -> Result<T, AppError> + Send + 'static,
    ) -> Result<T, AppError> {
        let _permit = self.permits.acquire().await.map_err(unexpected)?;
        tokio::task::spawn_blocking(work).await.map_err(unexpected)?
    }
}

fn unexpected(error: impl std::fmt::Display) -> AppError {
    AppError::Unexpected(error.to_string())
}

fn hash(password: &[u8]) -> Result<String, AppError> {
    let hash = Argon2::default().hash_password(password).map_err(unexpected)?;
    Ok(hash.to_string())
}

fn matches(password: &[u8], hash: &str) -> Result<bool, AppError> {
    let hash = PasswordHash::new(hash).map_err(unexpected)?;
    Ok(Argon2::default().verify_password(password, &hash).is_ok())
}

impl PasswordHasher for Argon2Hasher {
    fn hash<'a>(&'a self, password: &'a Password) -> PortFuture<'a, String> {
        let password = password.expose().to_owned();
        Box::pin(self.blocking(move || hash(password.as_bytes())))
    }

    fn verify<'a>(&'a self, password: &'a Password, hash: Option<&'a str>) -> PortFuture<'a, bool> {
        let password = password.expose().to_owned();
        let known = hash.is_some();
        let hash = hash.unwrap_or(&self.decoy).to_owned();
        Box::pin(self.blocking(move || Ok(matches(password.as_bytes(), &hash)? && known)))
    }
}
