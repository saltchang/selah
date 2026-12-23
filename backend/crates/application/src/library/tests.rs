use std::sync::Mutex;
use std::time::SystemTime;

use domain::library::{FieldChange, Subtitle, Year};
use domain::shared::MemberId;
use uuid::Uuid;

use super::*;
use crate::page::Limit;
use crate::tests::block_on;

const NOW: SystemTime = SystemTime::UNIX_EPOCH;

#[derive(Debug, PartialEq, Eq)]
enum Change {
    Create(String, Option<String>, AuditEvent),
    Update(MusicWorkId, Revision, WorkTitle, WorkDetails, AuditEvent),
}

pub(super) struct InMemory {
    works: Vec<MusicWorkSummary>,
    asked: Mutex<Vec<(Option<MusicWorkId>, usize)>>,
    changes: Mutex<Vec<Change>>,
}

pub(super) struct Fixed;

impl Clock for Fixed {
    fn now(&self) -> SystemTime {
        NOW
    }
}

impl MusicWorkRepository for InMemory {
    fn list(&self, after: Option<MusicWorkId>, count: usize) -> PortFuture<'_, Vec<MusicWorkSummary>> {
        self.asked.lock().unwrap().push((after, count));
        let rows = self
            .works
            .iter()
            .filter(|work| after.is_none_or(|after| work.id > after))
            .take(count)
            .cloned()
            .collect();
        Box::pin(async move { Ok(rows) })
    }

    fn find(&self, id: MusicWorkId) -> PortFuture<'_, MusicWork> {
        let found = self.works.iter().find(|work| work.id == id).cloned().map(detailed);
        Box::pin(async move { found.ok_or(AppError::NotFound) })
    }

    fn create<'a>(
        &'a self,
        title: &'a WorkTitle,
        key: Option<&'a IdempotencyKey>,
        event: AuditEvent,
    ) -> PortFuture<'a, MusicWorkSummary> {
        let key = key.map(|key| key.as_str().to_owned());
        self.changes
            .lock()
            .unwrap()
            .push(Change::Create(title.as_str().to_owned(), key, event));
        Box::pin(async move { Ok(work(1)) })
    }

    fn update<'a>(
        &'a self,
        id: MusicWorkId,
        revision: Revision,
        title: &'a WorkTitle,
        details: &'a WorkDetails,
        event: AuditEvent,
    ) -> PortFuture<'a, MusicWork> {
        self.changes
            .lock()
            .unwrap()
            .push(Change::Update(id, revision, title.clone(), details.clone(), event));
        Box::pin(async move { Ok(detailed(work(2))) })
    }
}

struct Down;

fn down<T: Send + 'static>() -> PortFuture<'static, T> {
    Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
}

impl MusicWorkRepository for Down {
    fn list(&self, _: Option<MusicWorkId>, _: usize) -> PortFuture<'_, Vec<MusicWorkSummary>> {
        down()
    }

    fn find(&self, _: MusicWorkId) -> PortFuture<'_, MusicWork> {
        down()
    }

    fn create<'a>(
        &'a self,
        _: &'a WorkTitle,
        _: Option<&'a IdempotencyKey>,
        _: AuditEvent,
    ) -> PortFuture<'a, MusicWorkSummary> {
        down()
    }

    fn update<'a>(
        &'a self,
        _: MusicWorkId,
        _: Revision,
        _: &'a WorkTitle,
        _: &'a WorkDetails,
        _: AuditEvent,
    ) -> PortFuture<'a, MusicWork> {
        down()
    }
}

pub(super) fn work(n: u128) -> MusicWorkSummary {
    MusicWorkSummary {
        id: MusicWorkId::new(Uuid::from_u128(n)),
        title: WorkTitle::parse(&format!("Work {n}")).unwrap(),
        version_count: 1,
        revision: Revision(1),
    }
}

fn detailed(summary: MusicWorkSummary) -> MusicWork {
    MusicWork {
        summary,
        details: WorkDetails {
            subtitle: Subtitle::parse("Subtitle").ok(),
            year: Year::new(1779).ok(),
            ..WorkDetails::default()
        },
    }
}

fn retitled() -> WorkChange {
    WorkChange {
        title: Some(title()),
        subtitle: FieldChange::Clear,
        ..WorkChange::default()
    }
}

pub(super) fn library(count: u128) -> InMemory {
    InMemory {
        works: (1..=count).map(work).collect(),
        asked: Mutex::new(Vec::new()),
        changes: Mutex::new(Vec::new()),
    }
}

pub(super) fn actor(role: Role) -> Actor {
    Actor {
        member: MemberId::new(Uuid::from_u128(7)),
        role,
    }
}

fn title() -> WorkTitle {
    WorkTitle::parse("奇異恩典").unwrap()
}

pub(super) fn event(action: AuditAction) -> AuditEvent {
    AuditEvent {
        member: Some(actor(Role::Editor).member),
        action,
        occurred_at: NOW,
    }
}

#[test]
fn asks_the_repository_for_one_row_more_than_the_limit() {
    let repository = library(5);
    let request = PageRequest {
        after: None,
        limit: Limit::new(2).unwrap(),
    };
    block_on(list_music_works(&repository, request)).unwrap();
    assert_eq!(*repository.asked.lock().unwrap(), vec![(None, 3)]);
}

#[test]
fn the_first_page_tells_that_more_works_exist() {
    let request = PageRequest {
        after: None,
        limit: Limit::new(2).unwrap(),
    };
    let page = block_on(list_music_works(&library(3), request)).unwrap();
    assert_eq!(
        page,
        Page {
            items: vec![work(1), work(2)],
            has_more: true
        }
    );
}

#[test]
fn the_page_after_a_cursor_starts_after_that_work() {
    let request = PageRequest {
        after: Some(work(2).id),
        limit: Limit::new(2).unwrap(),
    };
    let page = block_on(list_music_works(&library(3), request)).unwrap();
    assert_eq!(
        page,
        Page {
            items: vec![work(3)],
            has_more: false
        }
    );
}

#[test]
fn passes_on_the_repository_error() {
    let request = PageRequest {
        after: None,
        limit: Limit::MAX,
    };
    assert_eq!(
        block_on(list_music_works(&Down, request)),
        Err(AppError::Unavailable("database".to_owned()))
    );
}

#[test]
fn gets_the_work_with_the_id() {
    assert_eq!(block_on(get_music_work(&library(3), work(2).id)), Ok(detailed(work(2))));
    assert_eq!(
        block_on(get_music_work(&library(1), work(2).id)),
        Err(AppError::NotFound)
    );
}

#[test]
fn only_administrators_and_editors_may_edit_the_library() {
    let may =
        [Role::Administrator, Role::Editor, Role::Contributor, Role::Viewer].map(|role| may_edit_library(&actor(role)));
    assert_eq!(may, [true, true, false, false]);
}

#[test]
fn an_editor_creates_a_work_with_the_key_and_an_activity_record() {
    let repository = library(0);
    let key = IdempotencyKey::parse("k1").unwrap();
    let created = block_on(create_music_work(
        &repository,
        &Fixed,
        &actor(Role::Editor),
        &title(),
        Some(&key),
    ));
    assert_eq!(created, Ok(work(1)));
    assert_eq!(
        *repository.changes.lock().unwrap(),
        vec![Change::Create(
            "奇異恩典".to_owned(),
            Some("k1".to_owned()),
            event(AuditAction::MusicWorkCreated)
        )]
    );
}

#[test]
fn an_editor_updates_only_the_changed_fields_with_an_activity_record() {
    let repository = library(2);
    let id = work(2).id;
    let updated = block_on(update_music_work(
        &repository,
        &Fixed,
        &actor(Role::Editor),
        id,
        Revision(1),
        retitled(),
    ));
    assert_eq!(updated, Ok(detailed(work(2))));
    assert_eq!(
        *repository.changes.lock().unwrap(),
        vec![Change::Update(
            id,
            Revision(1),
            title(),
            WorkDetails {
                subtitle: None,
                ..detailed(work(2)).details
            },
            event(AuditAction::MusicWorkUpdated)
        )]
    );
}

#[test]
fn an_update_of_another_revision_or_a_missing_work_changes_nothing() {
    let repository = library(1);
    let update = |id, revision| {
        let editor = actor(Role::Editor);
        block_on(update_music_work(
            &repository,
            &Fixed,
            &editor,
            id,
            revision,
            retitled(),
        ))
    };
    assert_eq!(update(work(1).id, Revision(2)), Err(AppError::PreconditionFailed));
    assert_eq!(update(work(2).id, Revision(1)), Err(AppError::NotFound));
    assert!(repository.changes.lock().unwrap().is_empty());
}

#[test]
fn a_viewer_changes_nothing() {
    let repository = library(0);
    let viewer = actor(Role::Viewer);
    let created = block_on(create_music_work(&repository, &Fixed, &viewer, &title(), None));
    let updated = block_on(update_music_work(
        &repository,
        &Fixed,
        &viewer,
        work(1).id,
        Revision(1),
        retitled(),
    ));
    assert_eq!((created, updated), (Err(AppError::Forbidden), Err(AppError::Forbidden)));
    assert!(repository.changes.lock().unwrap().is_empty());
}

#[test]
fn a_change_passes_on_the_repository_error() {
    let editor = actor(Role::Editor);
    let unavailable = Err(AppError::Unavailable("database".to_owned()));
    assert_eq!(
        block_on(create_music_work(&Down, &Fixed, &editor, &title(), None)),
        unavailable
    );
    assert_eq!(
        block_on(update_music_work(
            &Down,
            &Fixed,
            &editor,
            work(1).id,
            Revision(1),
            retitled()
        )),
        Err(AppError::Unavailable("database".to_owned()))
    );
}
