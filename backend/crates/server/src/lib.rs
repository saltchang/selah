pub mod check_storage;
pub mod config;
pub mod create_admin;
mod failure;
pub mod log;
pub mod metrics;
pub mod migrate;
pub mod serve;

use application::identity::TokenSource;
use infrastructure::identity::RandomTokens;

/// 256 random bits in 64 hex digits.
#[must_use]
pub fn generate_key() -> String {
    RandomTokens.generate().expose().to_owned()
}
