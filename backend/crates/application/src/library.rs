use domain::audit::{AuditAction, AuditEvent};
use domain::library::{MusicWork, MusicWorkSummary, Revision, WorkChange, WorkDetails, WorkTitle};
use domain::shared::{Actor, MusicWorkId, Role};

use crate::clock::Clock;
use crate::error::{AppError, PortFuture};
use crate::idempotency::IdempotencyKey;
use crate::page::{Page, PageRequest};

/// Each method that changes data writes its event to the activity log in the same transaction, with the changed work
/// as the event's target.
pub trait MusicWorkRepository: Send + Sync {
    /// Up to `count` works in ID order, starting after the work `after`.
    fn list(&self, after: Option<MusicWorkId>, count: usize) -> PortFuture<'_, Vec<MusicWorkSummary>>;
    /// The work with the ID. Fails with `AppError::NotFound` when no work has the ID.
    fn find(&self, id: MusicWorkId) -> PortFuture<'_, MusicWork>;
    /// Stores a work with the title and its first version, whose catalog number is the largest one plus 1, or a lower
    /// free one when the largest possible number is taken. When the event's member created a work with `key` in the
    /// last 24 hours, stores nothing and resolves to that work.
    fn create<'a>(
        &'a self,
        title: &'a WorkTitle,
        key: Option<&'a IdempotencyKey>,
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
}

pub mod link;
pub mod person;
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

/// Creates a music work with its first version. A request again with the same key returns the same work.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, or the repository's error.
pub async fn create_music_work(
    repository: &dyn MusicWorkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    title: &WorkTitle,
    key: Option<&IdempotencyKey>,
) -> Result<MusicWorkSummary, AppError> {
    let event = edit(actor, AuditAction::MusicWorkCreated, clock)?;
    repository.create(title, key, event).await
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

fn edit(actor: &Actor, action: AuditAction, clock: &dyn Clock) -> Result<AuditEvent, AppError> {
    may_edit_library(actor).then_some(()).ok_or(AppError::Forbidden)?;
    Ok(AuditEvent {
        member: Some(actor.member),
        action,
        occurred_at: clock.now(),
    })
}

#[cfg(test)]
mod tests;
