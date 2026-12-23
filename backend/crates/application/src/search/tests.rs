use domain::shared::{MusicWorkId, PersonId, ThemeId};
use uuid::Uuid;

use super::*;
use crate::page::Limit;
use crate::tests::block_on;

/// Works 1 to 3, which every text matches.
struct Three;

fn hit(n: u128) -> SearchHit {
    SearchHit {
        key: SearchKey {
            rank: 1,
            work: MusicWorkId::new(Uuid::from_u128(n)),
        },
        title: format!("Work {n}"),
        subtitle: None,
        versions: Vec::new(),
    }
}

fn theme() -> ThemeHit {
    ThemeHit {
        id: ThemeId::new(Uuid::from_u128(8)),
        name: "Work".to_owned(),
    }
}

impl SearchRepository for Three {
    fn search<'a>(
        &'a self,
        _: &'a SearchText,
        after: Option<SearchKey>,
        count: usize,
    ) -> PortFuture<'a, Vec<SearchHit>> {
        let hits = (1..=3).map(hit).filter(|hit| after.is_none_or(|after| hit.key > after));
        let hits = hits.take(count).collect();
        Box::pin(async { Ok(hits) })
    }

    fn themes<'a>(&'a self, _: &'a SearchText, count: usize) -> PortFuture<'a, Vec<ThemeHit>> {
        assert_eq!(count, Limit::MAX.get());
        Box::pin(async { Ok(vec![theme()]) })
    }

    fn people<'a>(&'a self, _: &'a SearchText, count: usize) -> PortFuture<'a, Vec<PersonHit>> {
        assert_eq!(count, PEOPLE_COUNT);
        Box::pin(async { Ok(vec![person()]) })
    }
}

fn person() -> PersonHit {
    PersonHit {
        id: PersonId::new(Uuid::from_u128(9)),
        name: "Worker".to_owned(),
    }
}

struct Down;

impl SearchRepository for Down {
    fn search<'a>(&'a self, _: &'a SearchText, _: Option<SearchKey>, _: usize) -> PortFuture<'a, Vec<SearchHit>> {
        Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
    }

    fn themes<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<ThemeHit>> {
        Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
    }

    fn people<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<PersonHit>> {
        Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
    }
}

fn page(repository: &dyn SearchRepository, after: Option<SearchKey>) -> Result<SearchResults, AppError> {
    let limit = Limit::new(2).unwrap();
    let text = SearchText::parse("work").unwrap();
    block_on(search(repository, &text, PageRequest { after, limit }))
}

#[test]
fn a_page_holds_the_limit_and_tells_that_more_hits_exist() {
    let first = page(&Three, None).unwrap();
    assert_eq!((first.themes, first.people), (vec![theme()], vec![person()]));
    assert_eq!((first.works.items, first.works.has_more), (vec![hit(1), hit(2)], true));
}

#[test]
fn the_next_page_starts_after_the_key_and_has_no_themes_and_no_people() {
    let last = page(&Three, Some(hit(2).key)).unwrap();
    assert_eq!((last.themes, last.people), (vec![], vec![]));
    assert_eq!((last.works.items, last.works.has_more), (vec![hit(3)], false));
}

#[test]
fn a_failing_repository_fails_the_search() {
    assert_eq!(page(&Down, None), Err(AppError::Unavailable("database".to_owned())));
}
