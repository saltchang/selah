use std::sync::Mutex;

use domain::library::WorkTitle;
use domain::shared::{MusicWorkId, Role};
use uuid::Uuid;

use super::*;
use crate::library::tests::{Fixed, actor, event};
use crate::page::Limit;
use crate::tests::block_on;

#[derive(Debug, PartialEq, Eq)]
enum Change {
    Create(PersonName, Option<IdempotencyKey>, AuditEvent),
    Update(PersonId, Revision, PersonName, AuditEvent),
    Add(CreditTarget, CreditRole, PersonId, AuditEvent),
    Remove(CreditTarget, CreditRole, PersonId, AuditEvent),
}

/// One person, whom works 1 to 3 credit as the lyricist, and the changes that the use cases asked for.
#[derive(Default)]
struct OnePerson {
    changes: Mutex<Vec<Change>>,
}

const TARGET: CreditTarget = CreditTarget::MusicWork(MusicWorkId::new(Uuid::from_u128(1)));
const ROLE: CreditRole = CreditRole::Lyricist;

fn name(name: &str) -> PersonName {
    PersonName::parse(name).unwrap()
}

fn person() -> Person {
    Person {
        id: PersonId::new(Uuid::from_u128(5)),
        name: name("John Newton"),
        revision: Revision(3),
    }
}

fn credited(n: u128) -> PersonCredit {
    PersonCredit {
        role: ROLE,
        work: MusicWorkId::new(Uuid::from_u128(n)),
        title: WorkTitle::parse("Work").unwrap(),
        version: None,
    }
}

impl OnePerson {
    fn change<T: Send + 'static>(&self, change: Change, value: T) -> PortFuture<'_, T> {
        self.changes.lock().unwrap().push(change);
        Box::pin(async { Ok(value) })
    }
}

impl PersonRepository for OnePerson {
    fn matching<'a>(&'a self, _: &'a PersonName, count: usize) -> PortFuture<'a, Vec<Person>> {
        assert_eq!(count, SUGGESTION_COUNT);
        Box::pin(async { Ok(vec![person()]) })
    }

    fn find(&self, id: PersonId) -> PortFuture<'_, Person> {
        let found = (id == person().id).then(person);
        Box::pin(async { found.ok_or(AppError::NotFound) })
    }

    fn create<'a>(
        &'a self,
        name: &'a PersonName,
        key: Option<&'a IdempotencyKey>,
        event: AuditEvent,
    ) -> PortFuture<'a, Person> {
        self.change(Change::Create(name.clone(), key.cloned(), event), person())
    }

    fn update<'a>(
        &'a self,
        id: PersonId,
        revision: Revision,
        name: &'a PersonName,
        event: AuditEvent,
    ) -> PortFuture<'a, Person> {
        self.change(Change::Update(id, revision, name.clone(), event), person())
    }

    fn credits_of(&self, target: CreditTarget) -> PortFuture<'_, Vec<Credit>> {
        let credit = Credit {
            role: ROLE,
            person: person(),
        };
        let found = (target == TARGET).then(|| vec![credit]);
        Box::pin(async { found.ok_or(AppError::NotFound) })
    }

    fn credits_by(
        &self,
        _: PersonId,
        after: Option<PersonCreditKey>,
        count: usize,
    ) -> PortFuture<'_, Vec<PersonCredit>> {
        let credits = (1..=3).map(credited);
        let rows = credits.filter(|credit| after.is_none_or(|after| credit.key() > after));
        let rows = rows.take(count).collect();
        Box::pin(async { Ok(rows) })
    }

    fn add_credit(
        &self,
        target: CreditTarget,
        role: CreditRole,
        person: PersonId,
        event: AuditEvent,
    ) -> PortFuture<'_, ()> {
        self.change(Change::Add(target, role, person, event), ())
    }

    fn remove_credit(
        &self,
        target: CreditTarget,
        role: CreditRole,
        person: PersonId,
        event: AuditEvent,
    ) -> PortFuture<'_, ()> {
        self.change(Change::Remove(target, role, person, event), ())
    }
}

#[test]
fn reads_people_and_credits() {
    let people = OnePerson::default();
    assert_eq!(block_on(suggest_people(&people, &name("john"))), Ok(vec![person()]));
    assert_eq!(block_on(get_person(&people, person().id)), Ok(person()));
    let credits = block_on(list_credits(&people, TARGET)).unwrap();
    assert_eq!(credits.len(), 1);
}

#[test]
fn a_page_of_credits_starts_after_the_key() {
    let people = OnePerson::default();
    let page = |after| {
        let limit = Limit::new(2).unwrap();
        block_on(list_person_credits(&people, person().id, PageRequest { after, limit })).unwrap()
    };
    let first = page(None);
    assert_eq!((&first.items, first.has_more), (&vec![credited(1), credited(2)], true));
    let last = page(first.items.last().map(PersonCredit::key));
    assert_eq!((last.items, last.has_more), (vec![credited(3)], false));
}

#[test]
fn an_editor_changes_people_and_credits_with_an_event_each() {
    let people = OnePerson::default();
    let editor = actor(Role::Editor);
    let id = person().id;
    let key = IdempotencyKey::parse("key").unwrap();
    block_on(create_person(&people, &Fixed, &editor, &name("New"), Some(&key))).unwrap();
    for new in [Some(name("Renamed")), None] {
        block_on(update_person(&people, &Fixed, &editor, id, Revision(3), new)).unwrap();
    }
    block_on(add_credit(&people, &Fixed, &editor, TARGET, ROLE, id)).unwrap();
    block_on(remove_credit(&people, &Fixed, &editor, TARGET, ROLE, id)).unwrap();
    let role = "lyricist";
    assert_eq!(
        *people.changes.lock().unwrap(),
        [
            Change::Create(name("New"), Some(key), event(AuditAction::PersonCreated)),
            Change::Update(id, Revision(3), name("Renamed"), event(AuditAction::PersonUpdated)),
            Change::Update(id, Revision(3), person().name, event(AuditAction::PersonUpdated)),
            Change::Add(TARGET, ROLE, id, event(AuditAction::CreditAdded { role, person: id })),
            Change::Remove(TARGET, ROLE, id, event(AuditAction::CreditRemoved { role, person: id })),
        ]
    );
}

#[test]
fn an_update_of_another_revision_or_of_no_person_changes_nothing() {
    let people = OnePerson::default();
    let missing = PersonId::new(Uuid::nil());
    for (id, revision, error) in [
        (person().id, 2, AppError::PreconditionFailed),
        (missing, 3, AppError::NotFound),
    ] {
        let editor = actor(Role::Administrator);
        let updated = update_person(&people, &Fixed, &editor, id, Revision(revision), None);
        assert_eq!(block_on(updated), Err(error));
    }
    assert!(people.changes.lock().unwrap().is_empty());
}

#[test]
fn a_contributor_and_a_viewer_change_nothing() {
    let people = OnePerson::default();
    let id = person().id;
    for role in [Role::Contributor, Role::Viewer] {
        let actor = actor(role);
        let created = block_on(create_person(&people, &Fixed, &actor, &name("New"), None));
        let updated = block_on(update_person(&people, &Fixed, &actor, id, Revision(3), None));
        let added = block_on(add_credit(&people, &Fixed, &actor, TARGET, ROLE, id));
        let removed = block_on(remove_credit(&people, &Fixed, &actor, TARGET, ROLE, id));
        assert_eq!((created, updated), (Err(AppError::Forbidden), Err(AppError::Forbidden)));
        assert_eq!((added, removed), (Err(AppError::Forbidden), Err(AppError::Forbidden)));
    }
    assert!(people.changes.lock().unwrap().is_empty());
}
