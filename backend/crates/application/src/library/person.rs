use domain::audit::{AuditAction, AuditEvent};
use domain::library::{Credit, CreditRole, CreditTarget, Person, PersonCredit, PersonCreditKey, PersonName, Revision};
use domain::shared::{Actor, PersonId};

use super::edit;
use crate::clock::Clock;
use crate::error::{AppError, PortFuture};
use crate::idempotency::IdempotencyKey;
use crate::page::{Page, PageRequest};

/// How many people a list of suggestions holds at most.
pub const SUGGESTION_COUNT: usize = 20;

/// Each method that changes data writes its event to the activity log in the same transaction.
pub trait PersonRepository: Send + Sync {
    /// Up to `count` people whose name contains the text in any letter case, the best matches first.
    fn matching<'a>(&'a self, text: &'a PersonName, count: usize) -> PortFuture<'a, Vec<Person>>;
    /// Fails with `AppError::NotFound` when no person has the ID.
    fn find(&self, id: PersonId) -> PortFuture<'_, Person>;
    /// Stores a person. When the event's member created a person with `key` in the last 24 hours, stores nothing and
    /// resolves to that person.
    fn create<'a>(
        &'a self,
        name: &'a PersonName,
        key: Option<&'a IdempotencyKey>,
        event: AuditEvent,
    ) -> PortFuture<'a, Person>;
    /// Sets the name of the person and adds 1 to the revision, when `revision` is the current one.
    ///
    /// Fails with `AppError::NotFound` when no person has the ID, and `AppError::PreconditionFailed` when the revision
    /// is not the current one.
    fn update<'a>(
        &'a self,
        id: PersonId,
        revision: Revision,
        name: &'a PersonName,
        event: AuditEvent,
    ) -> PortFuture<'a, Person>;
    /// The credits of the target by role, and by name in each role. Fails with `AppError::NotFound` when the target
    /// does not exist.
    fn credits_of(&self, target: CreditTarget) -> PortFuture<'_, Vec<Credit>>;
    /// Up to `count` credits of the person in key order, starting after the key `after`. Fails with
    /// `AppError::NotFound` when no person has the ID.
    fn credits_by(
        &self,
        person: PersonId,
        after: Option<PersonCreditKey>,
        count: usize,
    ) -> PortFuture<'_, Vec<PersonCredit>>;
    /// Adds the credit. A credit that exists changes nothing and writes no event. Fails with `AppError::NotFound` when
    /// the target or the person does not exist.
    fn add_credit(
        &self,
        target: CreditTarget,
        role: CreditRole,
        person: PersonId,
        event: AuditEvent,
    ) -> PortFuture<'_, ()>;
    /// Removes the credit. A credit that does not exist changes nothing and writes no event.
    fn remove_credit(
        &self,
        target: CreditTarget,
        role: CreditRole,
        person: PersonId,
        event: AuditEvent,
    ) -> PortFuture<'_, ()>;
}

/// Lists the people whose name contains the text, the best matches first.
///
/// # Errors
///
/// Returns the repository's error.
pub async fn suggest_people(repository: &dyn PersonRepository, text: &PersonName) -> Result<Vec<Person>, AppError> {
    repository.matching(text, SUGGESTION_COUNT).await
}

/// Reads one person.
///
/// # Errors
///
/// Returns `AppError::NotFound` when no person has the ID, or the repository's error.
pub async fn get_person(repository: &dyn PersonRepository, id: PersonId) -> Result<Person, AppError> {
    repository.find(id).await
}

/// Creates a person. A request again with the same key returns the same person.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, or the repository's error.
pub async fn create_person(
    repository: &dyn PersonRepository,
    clock: &dyn Clock,
    actor: &Actor,
    name: &PersonName,
    key: Option<&IdempotencyKey>,
) -> Result<Person, AppError> {
    let event = edit(actor, AuditAction::PersonCreated, clock)?;
    repository.create(name, key, event).await
}

/// Changes the name of the person at `revision`. A name of `None` keeps the current name.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, `AppError::NotFound` when no person has the
/// ID, `AppError::PreconditionFailed` when `revision` is not the person's current revision, or the repository's error.
pub async fn update_person(
    repository: &dyn PersonRepository,
    clock: &dyn Clock,
    actor: &Actor,
    id: PersonId,
    revision: Revision,
    name: Option<PersonName>,
) -> Result<Person, AppError> {
    let event = edit(actor, AuditAction::PersonUpdated, clock)?;
    let current = repository.find(id).await?;
    if current.revision != revision {
        return Err(AppError::PreconditionFailed);
    }
    repository
        .update(id, revision, &name.unwrap_or(current.name), event)
        .await
}

/// Lists the credits of a music work or a version.
///
/// # Errors
///
/// Returns `AppError::NotFound` when the target does not exist, or the repository's error.
pub async fn list_credits(repository: &dyn PersonRepository, target: CreditTarget) -> Result<Vec<Credit>, AppError> {
    repository.credits_of(target).await
}

/// Lists what credits a person, by role.
///
/// # Errors
///
/// Returns `AppError::NotFound` when no person has the ID, or the repository's error.
pub async fn list_person_credits(
    repository: &dyn PersonRepository,
    person: PersonId,
    request: PageRequest<PersonCreditKey>,
) -> Result<Page<PersonCredit>, AppError> {
    let rows = repository
        .credits_by(person, request.after, request.limit.get() + 1)
        .await?;
    Ok(Page::from_lookahead(rows, request.limit))
}

/// Credits a person on a music work or a version. A credit that exists stays as it is.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, `AppError::NotFound` when the target or the
/// person does not exist, or the repository's error.
pub async fn add_credit(
    repository: &dyn PersonRepository,
    clock: &dyn Clock,
    actor: &Actor,
    target: CreditTarget,
    role: CreditRole,
    person: PersonId,
) -> Result<(), AppError> {
    let action = AuditAction::CreditAdded {
        role: role.as_str(),
        person,
    };
    let event = edit(actor, action, clock)?;
    repository.add_credit(target, role, person, event).await
}

/// Removes the credit of a person from a music work or a version. A credit that does not exist is no error.
///
/// # Errors
///
/// Returns `AppError::Forbidden` when the actor may not edit the library, or the repository's error.
pub async fn remove_credit(
    repository: &dyn PersonRepository,
    clock: &dyn Clock,
    actor: &Actor,
    target: CreditTarget,
    role: CreditRole,
    person: PersonId,
) -> Result<(), AppError> {
    let action = AuditAction::CreditRemoved {
        role: role.as_str(),
        person,
    };
    let event = edit(actor, action, clock)?;
    repository.remove_credit(target, role, person, event).await
}

#[cfg(test)]
mod tests;
