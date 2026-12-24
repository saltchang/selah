use domain::audit::{AuditAction, AuditEvent};
use domain::library::{MusicWorkSummary, Revision, Version, VersionChange, VersionDetails};
use domain::shared::{Actor, MusicWorkId, VersionId};

use super::{MusicWorkRepository, edit, removal};
use crate::clock::Clock;
use crate::error::{AppError, PortFuture};
use crate::idempotency::IdempotentRequest;

pub trait VersionRepository: Send + Sync {
    /// The work's versions in catalog number order. Fails with `AppError::NotFound` when no work has the ID.
    fn of_work(&self, work: MusicWorkId) -> PortFuture<'_, Vec<Version>>;
    /// Fails with `AppError::NotFound` when no version has the ID.
    fn find(&self, id: VersionId) -> PortFuture<'_, Version>;
    /// Stores a version of the work and writes the event to the activity log in the same transaction. A version without
    /// a catalog number gets one as `MusicWorkRepository::create` says. When the event's member created a version with
    /// `request` in the last 24 hours, stores nothing and resolves to that version.
    ///
    /// Fails with `AppError::NotFound` when no work has the ID, `AppError::CatalogNumberTaken` when another version has
    /// the catalog number, and `AppError::IdempotencyKeyReused` when the member sent the key with other content in the
    /// last 24 hours.
    fn create<'a>(
        &'a self,
        work: MusicWorkId,
        version: &'a VersionChange,
        request: Option<&'a IdempotentRequest>,
        event: AuditEvent,
    ) -> PortFuture<'a, Version>;
    /// Sets the details of the version and adds 1 to its revision, when `revision` is its current revision, and writes
    /// the event to the activity log in the same transaction.
    ///
    /// Fails with `AppError::NotFound` when no version has the ID, `AppError::PreconditionFailed` when the revision is
    /// not the current one, and `AppError::CatalogNumberTaken` when another version has the catalog number.
    fn update<'a>(
        &'a self,
        id: VersionId,
        revision: Revision,
        details: &'a VersionDetails,
        event: AuditEvent,
    ) -> PortFuture<'a, Version>;
    /// Deletes the version and writes the event to the activity log in the same transaction.
    ///
    /// Fails with `AppError::NotFound` when no version has the ID, and `AppError::Conflict` when it is the only version
    /// of its work.
    fn delete(&self, id: VersionId, event: AuditEvent) -> PortFuture<'_, ()>;
}

/// Lists the versions of a music work with their score files.
///
/// # Errors
///
/// Returns `AppError::NotFound` when no work has the ID, or the repository's error.
pub async fn list_versions(repository: &dyn VersionRepository, work: MusicWorkId) -> Result<Vec<Version>, AppError> {
    repository.of_work(work).await
}

/// Reads one version with its music work.
///
/// # Errors
///
/// Returns `AppError::NotFound` when no version has the ID, or a repository's error.
pub async fn get_version(
    versions: &dyn VersionRepository,
    works: &dyn MusicWorkRepository,
    id: VersionId,
) -> Result<(Version, MusicWorkSummary), AppError> {
    let version = versions.find(id).await?;
    let work = works.find(version.work).await?;
    Ok((version, work.summary))
}

/// Creates a version of a music work. The same request again returns the same version.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, `AppError::NotFound` when no work has the ID,
/// `AppError::CatalogNumberTaken` when another version has the catalog number, `AppError::IdempotencyKeyReused` when the
/// key belongs to another request, or a repository's error.
pub async fn create_version(
    versions: &dyn VersionRepository,
    works: &dyn MusicWorkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    work: MusicWorkId,
    version: &VersionChange,
    request: Option<&IdempotentRequest>,
) -> Result<(Version, MusicWorkSummary), AppError> {
    let event = edit(actor, AuditAction::VersionCreated, clock)?;
    let version = versions.create(work, version, request, event).await?;
    let work = works.find(version.work).await?;
    Ok((version, work.summary))
}

/// Changes the fields that `change` names in the version at `revision`.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, `AppError::NotFound` when no version has the
/// ID, `AppError::PreconditionFailed` when `revision` is not the version's current revision,
/// `AppError::CatalogNumberTaken` when another version has the new catalog number, or a repository's error.
pub async fn update_version(
    versions: &dyn VersionRepository,
    works: &dyn MusicWorkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    id: VersionId,
    revision: Revision,
    change: VersionChange,
) -> Result<(Version, MusicWorkSummary), AppError> {
    let event = edit(actor, AuditAction::VersionUpdated { renumbered: None }, clock)?;
    let current = versions.find(id).await?;
    if current.revision != revision {
        return Err(AppError::PreconditionFailed);
    }
    let old = current.details.catalog_number;
    let details = change.apply(current.details);
    let new = details.catalog_number;
    let event = AuditEvent {
        action: AuditAction::VersionUpdated {
            renumbered: (old != new).then(|| (old.get(), new.get())),
        },
        ..event
    };
    let version = versions.update(id, revision, &details, event).await?;
    let work = works.find(version.work).await?;
    Ok((version, work.summary))
}

/// Deletes the version, unless it is the only version of its music work.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor is not an administrator, `AppError::NotFound` when no version has the ID,
/// `AppError::Conflict` when it is the only version of its work, or the repository's error.
pub async fn delete_version(
    versions: &dyn VersionRepository,
    clock: &dyn Clock,
    actor: &Actor,
    id: VersionId,
) -> Result<(), AppError> {
    let event = removal(actor, AuditAction::VersionDeleted, clock)?;
    versions.delete(id, event).await
}

#[cfg(test)]
mod tests;
