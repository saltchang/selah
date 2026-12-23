use domain::audit::{AuditAction, AuditEvent};
use domain::library::{
    MusicWorkSummary, RelatedPair, RelatedWork, ScripturePassage, ScriptureReference, Theme, ThemeName,
};
use domain::shared::{Actor, MusicWorkId, ScriptureReferenceId, ThemeId};

use super::edit;
use crate::clock::Clock;
use crate::error::{AppError, PortFuture};
use crate::page::{Page, PageRequest};

/// The themes, the scripture references and the related works of a music work, which lead a member to other works.
///
/// Each method that changes data writes its event to the activity log in the same transaction, with the edited work as
/// the event's target and with what it added or removed. A call that changes nothing writes no event. Each method that
/// takes a work, except a removal, fails with `AppError::NotFound` when no work has the ID.
pub trait WorkLinkRepository: Send + Sync {
    /// Every theme in name order.
    fn themes(&self) -> PortFuture<'_, Vec<Theme>>;
    /// Up to `count` works with the theme in ID order, starting after the work `after`. The letter case of the name
    /// does not matter.
    fn works_with_theme<'a>(
        &'a self,
        theme: &'a ThemeName,
        after: Option<MusicWorkId>,
        count: usize,
    ) -> PortFuture<'a, Vec<MusicWorkSummary>>;
    /// The themes of the work in name order.
    fn themes_of(&self, work: MusicWorkId) -> PortFuture<'_, Vec<Theme>>;
    /// Gives the work the theme with the name, and creates the theme when no theme has the name in any letter case.
    fn add_theme<'a>(&'a self, work: MusicWorkId, name: &'a ThemeName, event: AuditEvent) -> PortFuture<'a, Theme>;
    fn remove_theme(&self, work: MusicWorkId, theme: ThemeId, event: AuditEvent) -> PortFuture<'_, ()>;
    /// The references of the work in the order of the Bible.
    fn references_of(&self, work: MusicWorkId) -> PortFuture<'_, Vec<ScriptureReference>>;
    /// Adds the passage, or resolves to the reference of the work that has it.
    fn add_reference(
        &self,
        work: MusicWorkId,
        passage: ScripturePassage,
        event: AuditEvent,
    ) -> PortFuture<'_, ScriptureReference>;
    fn remove_reference(
        &self,
        work: MusicWorkId,
        reference: ScriptureReferenceId,
        event: AuditEvent,
    ) -> PortFuture<'_, ()>;
    /// The works that are related to the work, in ID order.
    fn related_to(&self, work: MusicWorkId) -> PortFuture<'_, Vec<RelatedWork>>;
    /// Relates both works to each other. Resolves to the other work, or to `None` when no work has its ID.
    fn relate(&self, pair: RelatedPair, event: AuditEvent) -> PortFuture<'_, Option<RelatedWork>>;
    fn unrelate(&self, work: MusicWorkId, other: MusicWorkId, event: AuditEvent) -> PortFuture<'_, ()>;
}

/// Lists every theme of the library.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn list_themes(repository: &dyn WorkLinkRepository) -> Result<Vec<Theme>, AppError> {
    repository.themes().await
}

/// Lists the music works with the theme in the order they were created.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn list_works_with_theme(
    repository: &dyn WorkLinkRepository,
    theme: &ThemeName,
    request: PageRequest<MusicWorkId>,
) -> Result<Page<MusicWorkSummary>, AppError> {
    let rows = repository
        .works_with_theme(theme, request.after, request.limit.get() + 1)
        .await?;
    Ok(Page::from_lookahead(rows, request.limit))
}

/// Lists the themes of one music work.
///
/// # Errors
///
/// Returns `AppError::NotFound` when no work has the ID, or the repository's error.
pub async fn list_work_themes(repository: &dyn WorkLinkRepository, work: MusicWorkId) -> Result<Vec<Theme>, AppError> {
    repository.themes_of(work).await
}

/// Adds a theme, new or not, to a music work.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, `AppError::NotFound` when no work has the
/// ID, or the repository's error.
pub async fn add_work_theme(
    repository: &dyn WorkLinkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    work: MusicWorkId,
    name: &ThemeName,
) -> Result<Theme, AppError> {
    let event = edit(actor, AuditAction::ThemeAdded, clock)?;
    repository.add_theme(work, name, event).await
}

/// Removes a theme from a music work.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, or the repository's error.
pub async fn remove_work_theme(
    repository: &dyn WorkLinkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    work: MusicWorkId,
    theme: ThemeId,
) -> Result<(), AppError> {
    let event = edit(actor, AuditAction::ThemeRemoved, clock)?;
    repository.remove_theme(work, theme, event).await
}

/// Lists the scripture references of one music work.
///
/// # Errors
///
/// Returns `AppError::NotFound` when no work has the ID, or the repository's error.
pub async fn list_scripture_references(
    repository: &dyn WorkLinkRepository,
    work: MusicWorkId,
) -> Result<Vec<ScriptureReference>, AppError> {
    repository.references_of(work).await
}

/// Adds a scripture reference to a music work.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, `AppError::NotFound` when no work has the
/// ID, or the repository's error.
pub async fn add_scripture_reference(
    repository: &dyn WorkLinkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    work: MusicWorkId,
    passage: ScripturePassage,
) -> Result<ScriptureReference, AppError> {
    let event = edit(actor, AuditAction::ScriptureReferenceAdded, clock)?;
    repository.add_reference(work, passage, event).await
}

/// Removes a scripture reference from a music work.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, or the repository's error.
pub async fn remove_scripture_reference(
    repository: &dyn WorkLinkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    work: MusicWorkId,
    reference: ScriptureReferenceId,
) -> Result<(), AppError> {
    let event = edit(actor, AuditAction::ScriptureReferenceRemoved, clock)?;
    repository.remove_reference(work, reference, event).await
}

/// Lists the works that are related to one music work.
///
/// # Errors
///
/// Returns `AppError::NotFound` when no work has the ID, or the repository's error.
pub async fn list_related_works(
    repository: &dyn WorkLinkRepository,
    work: MusicWorkId,
) -> Result<Vec<RelatedWork>, AppError> {
    repository.related_to(work).await
}

/// Relates two music works to each other. Returns the other work, or `None` when no work has its ID.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, `AppError::NotFound` when the edited
/// work does not exist, or the repository's error.
pub async fn add_related_work(
    repository: &dyn WorkLinkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    pair: RelatedPair,
) -> Result<Option<RelatedWork>, AppError> {
    let event = edit(actor, AuditAction::RelatedWorkAdded, clock)?;
    repository.relate(pair, event).await
}

/// Ends the relation of two music works.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, or the repository's error.
pub async fn remove_related_work(
    repository: &dyn WorkLinkRepository,
    clock: &dyn Clock,
    actor: &Actor,
    work: MusicWorkId,
    other: MusicWorkId,
) -> Result<(), AppError> {
    let event = edit(actor, AuditAction::RelatedWorkRemoved, clock)?;
    repository.unrelate(work, other, event).await
}

#[cfg(test)]
mod tests;
