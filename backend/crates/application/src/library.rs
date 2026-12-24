use domain::audit::{AuditAction, AuditEvent};
use domain::library::{MusicWork, MusicWorkSummary, NewMusicWork, Revision, WorkChange, WorkDetails, WorkTitle};
use domain::shared::{Actor, MusicWorkId, Role};

use crate::clock::Clock;
use crate::error::{AppError, PortFuture};
use crate::idempotency::IdempotentRequest;
use crate::page::{Page, PageRequest};

/// Each method that changes data writes its event to the activity log in the same transaction, with the changed work
/// as the event's target.
pub trait MusicWorkRepository: Send + Sync {
    /// Up to `count` works in ID order, starting after the work `after`.
    fn list(&self, after: Option<MusicWorkId>, count: usize) -> PortFuture<'_, Vec<MusicWorkSummary>>;
    /// The work with the ID. Fails with `AppError::NotFound` when no work has the ID.
    fn find(&self, id: MusicWorkId) -> PortFuture<'_, MusicWork>;
    /// Stores the work and its first version. A version without a catalog number gets the largest one plus 1, or a
    /// lower free one when the largest possible number is taken. When the event's member created a work with `request`
    /// in the last 24 hours, stores nothing and resolves to that work.
    ///
    /// Fails with `AppError::CatalogNumberTaken` when another version has the catalog number, and
    /// `AppError::IdempotencyKeyReused` when the member sent the key with other content in the last 24 hours.
    fn create<'a>(
        &'a self,
        work: &'a NewMusicWork,
        request: Option<&'a IdempotentRequest>,
        event: AuditEvent,
    ) -> PortFuture<'a, MusicWorkSummary>;
    /// Sets the title and the details of the work and adds 1 to its revision, when `revision` is its current revision.
    ///
    /// Fails with `AppError::NotFound` when no work has the ID, and `AppError::PreconditionFailed` when the revision
    /// is not the current one.
    fn update<'a>(
        &'a self,
        id: MusicWorkId,
        revision: Revision,
        title: &'a WorkTitle,
        details: &'a WorkDetails,
        event: AuditEvent,
    ) -> PortFuture<'a, MusicWork>;
    /// Deletes the work and everything that belongs only to it. Fails with `AppError::NotFound` when no work has the ID.
    fn delete(&self, id: MusicWorkId, event: AuditEvent) -> PortFuture<'_, ()>;
}

pub mod link;
pub mod person;
pub mod recent;
pub mod score_file;
pub mod version;

/// Whether the actor may add and change music works, versions, people and credits (docs/architecture/security.md#角色與權限).
pub(crate) const fn may_edit_library(actor: &Actor) -> bool {
    matches!(actor.role, Role::Administrator | Role::Editor)
}

/// Lists music works in the order they were created.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn list_music_works(
    repository: &dyn MusicWorkRepository,
    request: PageRequest<MusicWorkId>,
) -> Result<Page<MusicWorkSummary>, AppError> {
    let rows = repository.list(request.after, request.limit.get() + 1).await?;
    Ok(Page::from_lookahead(rows, request.limit))
}

/// Reads one music work.
///
/// # Errors
///
/// Returns `AppError::NotFound` when no work has the ID, or the repository's error.
pub async fn get_music_work(repository: &dyn MusicWorkRepository, id: MusicWorkId) -> Result<MusicWork, AppError> {
    repository.find(id).await
}

/// Creates a music work with its first version. The same request again returns the same work.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, `AppError::CatalogNumberTaken` when another
/// version has the catalog number, `AppError::IdempotencyKeyReused` when the key belongs to another request, or the
/// repository's error.
pub async fn create_music_work(
    repository: &dyn MusicWorkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    work: &NewMusicWork,
    request: Option<&IdempotentRequest>,
) -> Result<MusicWorkSummary, AppError> {
    let event = edit(actor, AuditAction::MusicWorkCreated, clock)?;
    repository.create(work, request, event).await
}

/// Changes the fields that `change` names in the music work at `revision`.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, `AppError::NotFound` when no work has the
/// ID, `AppError::PreconditionFailed` when `revision` is not the work's current revision, or the repository's error.
pub async fn update_music_work(
    repository: &dyn MusicWorkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    id: MusicWorkId,
    revision: Revision,
    change: WorkChange,
) -> Result<MusicWork, AppError> {
    let event = edit(actor, AuditAction::MusicWorkUpdated, clock)?;
    let current = repository.find(id).await?;
    if current.summary.revision != revision {
        return Err(AppError::PreconditionFailed);
    }
    let (title, details) = change.apply(current);
    repository.update(id, revision, &title, &details, event).await
}

/// Deletes the music work with its versions.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor is not an administrator, `AppError::NotFound` when no work has the ID, or
/// the repository's error.
pub async fn delete_music_work(
    repository: &dyn MusicWorkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    id: MusicWorkId,
) -> Result<(), AppError> {
    let event = removal(actor, AuditAction::MusicWorkDeleted, clock)?;
    repository.delete(id, event).await
}

/// The event of an action that only a member who may edit the library does.
fn edit(actor: &Actor, action: AuditAction, clock: &dyn Clock) -> Result<AuditEvent, AppError> {
    allowed(may_edit_library(actor), actor, action, clock)
}

/// The event of the deletion of a music work or a version, which only an administrator does.
fn removal(actor: &Actor, action: AuditAction, clock: &dyn Clock) -> Result<AuditEvent, AppError> {
    allowed(actor.role == Role::Administrator, actor, action, clock)
}

fn allowed(may: bool, actor: &Actor, action: AuditAction, clock: &dyn Clock) -> Result<AuditEvent, AppError> {
    may.then(|| AuditEvent {
        member: Some(actor.member),
        action,
        occurred_at: clock.now(),
    })
    .ok_or(AppError::Forbidden)
}

#[cfg(test)]
mod tests;
