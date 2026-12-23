use std::sync::Mutex;

use domain::library::ScriptureBook;
use domain::shared::Role;
use uuid::Uuid;

use super::*;
use crate::library::tests::{Fixed, actor, event, work};
use crate::page::Limit;
use crate::tests::block_on;

/// Work 1 has theme 1, reference 1 and the related work 2. Keeps the event of each change that a use case asked for.
#[derive(Default)]
struct Links {
    events: Mutex<Vec<AuditEvent>>,
}

impl Links {
    fn record<T: Send + 'static>(&self, event: AuditEvent, value: T) -> PortFuture<'_, T> {
        self.events.lock().unwrap().push(event);
        Box::pin(async { Ok(value) })
    }
}

fn theme() -> Theme {
    Theme {
        id: ThemeId::new(Uuid::from_u128(1)),
        name: ThemeName::parse("恩典").unwrap(),
    }
}

fn reference() -> ScriptureReference {
    let book = ScriptureBook::parse("EPH").unwrap();
    ScriptureReference {
        id: ScriptureReferenceId::new(Uuid::from_u128(1)),
        passage: ScripturePassage::new(book, (2, Some(8)), (None, Some(9))).unwrap(),
    }
}

fn related() -> RelatedWork {
    RelatedWork {
        id: work(2).id,
        title: "Work 2".to_owned(),
        subtitle: None,
    }
}

impl WorkLinkRepository for Links {
    fn themes(&self) -> PortFuture<'_, Vec<Theme>> {
        Box::pin(async { Ok(vec![theme()]) })
    }

    fn works_with_theme<'a>(
        &'a self,
        _: &'a ThemeName,
        after: Option<MusicWorkId>,
        count: usize,
    ) -> PortFuture<'a, Vec<MusicWorkSummary>> {
        let works = (1..=3)
            .map(work)
            .filter(|work| after.is_none_or(|after| work.id > after));
        let works = works.take(count).collect();
        Box::pin(async { Ok(works) })
    }

    fn themes_of(&self, _: MusicWorkId) -> PortFuture<'_, Vec<Theme>> {
        Box::pin(async { Ok(vec![theme()]) })
    }

    fn add_theme<'a>(&'a self, _: MusicWorkId, _: &'a ThemeName, event: AuditEvent) -> PortFuture<'a, Theme> {
        self.record(event, theme())
    }

    fn remove_theme(&self, _: MusicWorkId, _: ThemeId, event: AuditEvent) -> PortFuture<'_, ()> {
        self.record(event, ())
    }

    fn references_of(&self, _: MusicWorkId) -> PortFuture<'_, Vec<ScriptureReference>> {
        Box::pin(async { Ok(vec![reference()]) })
    }

    fn add_reference(
        &self,
        _: MusicWorkId,
        _: ScripturePassage,
        event: AuditEvent,
    ) -> PortFuture<'_, ScriptureReference> {
        self.record(event, reference())
    }

    fn remove_reference(&self, _: MusicWorkId, _: ScriptureReferenceId, event: AuditEvent) -> PortFuture<'_, ()> {
        self.record(event, ())
    }

    fn related_to(&self, _: MusicWorkId) -> PortFuture<'_, Vec<RelatedWork>> {
        Box::pin(async { Ok(vec![related()]) })
    }

    fn relate(&self, _: RelatedPair, event: AuditEvent) -> PortFuture<'_, Option<RelatedWork>> {
        self.record(event, Some(related()))
    }

    fn unrelate(&self, _: MusicWorkId, _: MusicWorkId, event: AuditEvent) -> PortFuture<'_, ()> {
        self.record(event, ())
    }
}

/// The result of each of the six changes by a member with the role.
fn change_all(links: &Links, role: Role) -> [Result<(), AppError>; 6] {
    let actor = actor(role);
    let id = work(1).id;
    let pair = RelatedPair::new(id, work(2).id).unwrap();
    [
        block_on(add_work_theme(links, &Fixed, &actor, id, &theme().name)).map(|added| assert_eq!(added, theme())),
        block_on(remove_work_theme(links, &Fixed, &actor, id, theme().id)),
        block_on(add_scripture_reference(links, &Fixed, &actor, id, reference().passage))
            .map(|added| assert_eq!(added, reference())),
        block_on(remove_scripture_reference(links, &Fixed, &actor, id, reference().id)),
        block_on(add_related_work(links, &Fixed, &actor, pair)).map(|added| assert_eq!(added, Some(related()))),
        block_on(remove_related_work(links, &Fixed, &actor, id, work(2).id)),
    ]
}

#[test]
fn an_editor_changes_the_links_with_one_event_for_each_change() {
    let links = Links::default();
    assert_eq!(change_all(&links, Role::Editor), [const { Ok(()) }; 6]);
    let expected = [
        AuditAction::ThemeAdded,
        AuditAction::ThemeRemoved,
        AuditAction::ScriptureReferenceAdded,
        AuditAction::ScriptureReferenceRemoved,
        AuditAction::RelatedWorkAdded,
        AuditAction::RelatedWorkRemoved,
    ];
    assert_eq!(*links.events.lock().unwrap(), expected.map(event));
}

#[test]
fn a_contributor_and_a_viewer_change_nothing() {
    for role in [Role::Contributor, Role::Viewer] {
        let links = Links::default();
        assert_eq!(change_all(&links, role), [const { Err(AppError::Forbidden) }; 6]);
        assert_eq!(*links.events.lock().unwrap(), []);
    }
}

#[test]
fn a_member_reads_the_links() {
    let links = Links::default();
    let id = work(1).id;
    assert_eq!(block_on(list_themes(&links)), Ok(vec![theme()]));
    assert_eq!(block_on(list_work_themes(&links, id)), Ok(vec![theme()]));
    assert_eq!(block_on(list_scripture_references(&links, id)), Ok(vec![reference()]));
    assert_eq!(block_on(list_related_works(&links, id)), Ok(vec![related()]));
}

#[test]
fn the_works_with_a_theme_are_paged() {
    let page = |after| {
        let limit = Limit::new(2).unwrap();
        block_on(list_works_with_theme(
            &Links::default(),
            &theme().name,
            PageRequest { after, limit },
        ))
        .unwrap()
    };
    let first = page(None);
    assert_eq!((first.items, first.has_more), (vec![work(1), work(2)], true));
    let last = page(Some(work(2).id));
    assert_eq!((last.items, last.has_more), (vec![work(3)], false));
}
