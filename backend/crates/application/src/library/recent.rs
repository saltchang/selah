use std::time::SystemTime;

use domain::library::RecentVersion;
use domain::shared::{Actor, MemberId, VersionId};

use crate::clock::Clock;
use crate::error::{AppError, PortFuture};

/// How many versions the server keeps for each member.
pub const RECENT_VERSIONS: usize = 20;

pub trait RecentVersionRepository: Send + Sync {
    /// Up to `count` versions that the member opened, from the last one.
    fn opened_by(&self, member: MemberId, count: usize) -> PortFuture<'_, Vec<RecentVersion>>;
    /// Sets when the member last opened the version, and drops all but the last `keep` versions of the member.
    ///
    /// Fails with `AppError::NotFound` when no version has the ID.
    fn record(&self, member: MemberId, version: VersionId, at: SystemTime, keep: usize) -> PortFuture<'_, ()>;
}

/// Lists the versions that the member opened, from the last one.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn list_recent_versions(
    repository: &dyn RecentVersionRepository,
    actor: Actor,
) -> Result<Vec<RecentVersion>, AppError> {
    repository.opened_by(actor.member, RECENT_VERSIONS).await
}

/// Records that the member opened the version now.
///
/// # Errors
///
/// Returns `AppError::NotFound` when no version has the ID, or the repository's error.
pub async fn record_recent_version(
    repository: &dyn RecentVersionRepository,
    clock: &dyn Clock,
    actor: Actor,
    version: VersionId,
) -> Result<(), AppError> {
    repository
        .record(actor.member, version, clock.now(), RECENT_VERSIONS)
        .await
}

#[cfg(test)]
mod tests;
