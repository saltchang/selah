use std::sync::Mutex;

use domain::library::{Bpm, CatalogNumber, FieldChange, VersionKind};
use domain::shared::Role;
use uuid::Uuid;

use super::*;
use crate::library::tests::{Fixed, actor, event, library, request, work};
use crate::tests::block_on;

type Created = (MusicWorkId, VersionChange, Option<IdempotentRequest>, AuditEvent);

/// One version of work 1, and the changes that the use cases asked for.
#[derive(Default)]
struct OneVersion {
    updates: Mutex<Vec<(VersionId, Revision, VersionDetails, AuditEvent)>>,
    created: Mutex<Vec<Created>>,
    deleted: Mutex<Vec<(VersionId, AuditEvent)>>,
}

fn version() -> Version {
    Version {
        id: VersionId::new(Uuid::from_u128(5)),
        work: work(1).id,
        revision: Revision(3),
        details: VersionDetails {
            kind: VersionKind::Arrangement,
            ..VersionDetails::empty(number(7))
        },
        score_files: Vec::new(),
    }
}

fn number(number: i64) -> CatalogNumber {
    CatalogNumber::new(number).unwrap()
}

impl VersionRepository for OneVersion {
    fn of_work(&self, id: MusicWorkId) -> PortFuture<'_, Vec<Version>> {
        let found = (id == work(1).id).then(|| vec![version()]);
        Box::pin(async move { found.ok_or(AppError::NotFound) })
    }

    fn find(&self, id: VersionId) -> PortFuture<'_, Version> {
        let found = (id == version().id).then(version);
        Box::pin(async move { found.ok_or(AppError::NotFound) })
    }

    fn create<'a>(
        &'a self,
        work: MusicWorkId,
        change: &'a VersionChange,
        request: Option<&'a IdempotentRequest>,
        event: AuditEvent,
    ) -> PortFuture<'a, Version> {
        self.created
            .lock()
            .unwrap()
            .push((work, change.clone(), request.cloned(), event));
        Box::pin(async { Ok(version()) })
    }

    fn delete(&self, id: VersionId, event: AuditEvent) -> PortFuture<'_, ()> {
        self.deleted.lock().unwrap().push((id, event));
        Box::pin(async { Ok(()) })
    }

    fn update<'a>(
        &'a self,
        id: VersionId,
        revision: Revision,
        details: &'a VersionDetails,
        event: AuditEvent,
    ) -> PortFuture<'a, Version> {
        self.updates
            .lock()
            .unwrap()
            .push((id, revision, details.clone(), event));
        Box::pin(async move {
            Ok(Version {
                details: details.clone(),
                ..version()
            })
        })
    }
}

fn update(
    versions: &OneVersion,
    role: Role,
    id: VersionId,
    revision: u32,
    change: VersionChange,
) -> Result<(Version, MusicWorkSummary), AppError> {
    block_on(update_version(
        versions,
        &library(1),
        &Fixed,
        &actor(role),
        id,
        Revision(revision),
        change,
    ))
}

#[test]
fn lists_the_versions_of_a_work() {
    let versions = OneVersion::default();
    assert_eq!(block_on(list_versions(&versions, work(1).id)), Ok(vec![version()]));
    assert_eq!(block_on(list_versions(&versions, work(2).id)), Err(AppError::NotFound));
}

#[test]
fn gets_the_version_with_its_work() {
    let versions = OneVersion::default();
    assert_eq!(
        block_on(get_version(&versions, &library(1), version().id)),
        Ok((version(), work(1)))
    );
    let missing = VersionId::new(Uuid::nil());
    assert_eq!(
        block_on(get_version(&versions, &library(1), missing)),
        Err(AppError::NotFound)
    );
}

#[test]
fn a_new_catalog_number_is_recorded_with_the_old_one() {
    let versions = OneVersion::default();
    let change = VersionChange {
        catalog_number: Some(number(9)),
        ..VersionChange::default()
    };
    let expected = VersionDetails {
        catalog_number: number(9),
        ..version().details
    };
    let (updated, of) = update(&versions, Role::Editor, version().id, 3, change).unwrap();
    assert_eq!((&updated.details, of), (&expected, work(1)));
    let renumbered = Some((7, 9));
    assert_eq!(
        *versions.updates.lock().unwrap(),
        vec![(
            version().id,
            Revision(3),
            expected,
            event(AuditAction::VersionUpdated { renumbered })
        )]
    );
}

#[test]
fn a_change_that_keeps_the_catalog_number_records_no_number() {
    let versions = OneVersion::default();
    let change = VersionChange {
        catalog_number: Some(number(7)),
        bpm: FieldChange::Set(Bpm::new(72).unwrap()),
        ..VersionChange::default()
    };
    update(&versions, Role::Administrator, version().id, 3, change).unwrap();
    let events: Vec<_> = versions
        .updates
        .lock()
        .unwrap()
        .iter()
        .map(|(.., event)| event.action)
        .collect();
    assert_eq!(events, [AuditAction::VersionUpdated { renumbered: None }]);
}

#[test]
fn an_update_without_the_role_the_revision_or_the_version_changes_nothing() {
    let versions = OneVersion::default();
    let missing = VersionId::new(Uuid::nil());
    let change = VersionChange::default;
    for (role, id, revision, error) in [
        (Role::Contributor, version().id, 3, AppError::Forbidden),
        (Role::Viewer, version().id, 3, AppError::Forbidden),
        (Role::Editor, version().id, 2, AppError::PreconditionFailed),
        (Role::Editor, missing, 3, AppError::NotFound),
    ] {
        assert_eq!(update(&versions, role, id, revision, change()), Err(error));
    }
    assert!(versions.updates.lock().unwrap().is_empty());
}

#[test]
fn only_administrators_and_editors_create_a_version() {
    let versions = OneVersion::default();
    let change = VersionChange {
        kind: Some(VersionKind::Arrangement),
        ..VersionChange::default()
    };
    let create = |role| {
        block_on(create_version(
            &versions,
            &library(1),
            &Fixed,
            &actor(role),
            work(1).id,
            &change,
            Some(&request()),
        ))
    };
    assert_eq!(create(Role::Contributor), Err(AppError::Forbidden));
    assert_eq!(create(Role::Viewer), Err(AppError::Forbidden));
    assert_eq!(create(Role::Editor), Ok((version(), work(1))));
    assert_eq!(
        *versions.created.lock().unwrap(),
        vec![(
            work(1).id,
            change.clone(),
            Some(request()),
            event(AuditAction::VersionCreated)
        )]
    );
}

#[test]
fn only_an_administrator_deletes_a_version() {
    let versions = OneVersion::default();
    let delete = |role| block_on(delete_version(&versions, &Fixed, &actor(role), version().id));
    for role in [Role::Editor, Role::Contributor, Role::Viewer] {
        assert_eq!(delete(role), Err(AppError::Forbidden));
    }
    assert_eq!(delete(Role::Administrator), Ok(()));
    assert_eq!(
        *versions.deleted.lock().unwrap(),
        vec![(version().id, event(AuditAction::VersionDeleted))]
    );
}
