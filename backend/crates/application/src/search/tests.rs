use domain::library::ThemeName;
use domain::shared::{MusicWorkId, ThemeId};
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

fn theme(n: usize) -> Theme {
    Theme {
        id: ThemeId::new(Uuid::from_u128(n as u128)),
        name: ThemeName::parse(&format!("Theme {n}")).unwrap(),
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

    fn themes<'a>(&'a self, _: &'a SearchText, count: usize) -> PortFuture<'a, Vec<Theme>> {
        Box::pin(async move { Ok((0..count).map(theme).collect()) })
    }
}

struct Down;

impl SearchRepository for Down {
    fn search<'a>(&'a self, _: &'a SearchText, _: Option<SearchKey>, _: usize) -> PortFuture<'a, Vec<SearchHit>> {
        Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
    }

    fn themes<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<Theme>> {
        Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
    }
}

fn page(repository: &dyn SearchRepository, after: Option<SearchKey>) -> Result<Page<SearchHit>, AppError> {
    let limit = Limit::new(2).unwrap();
    let text = SearchText::parse("work").unwrap();
    block_on(search(repository, &text, PageRequest { after, limit }))
}

#[test]
fn a_page_holds_the_limit_and_tells_that_more_hits_exist() {
    let first = page(&Three, None).unwrap();
    assert_eq!((first.items, first.has_more), (vec![hit(1), hit(2)], true));
}

#[test]
fn the_next_page_starts_after_the_key() {
    let last = page(&Three, Some(hit(2).key)).unwrap();
    assert_eq!((last.items, last.has_more), (vec![hit(3)], false));
}

#[test]
fn a_failing_repository_fails_the_search() {
    assert_eq!(page(&Down, None), Err(AppError::Unavailable("database".to_owned())));
}

#[test]
fn only_the_first_page_has_themes() {
    let limit = Limit::new(2).unwrap();
    let text = SearchText::parse("theme").unwrap();
    let themes = |repository, after| block_on(search_themes(repository, &text, PageRequest { after, limit }));
    assert_eq!(themes(&Three, None).unwrap().len(), 50);
    assert_eq!(themes(&Three, Some(hit(1).key)), Ok(vec![]));
    assert_eq!(themes(&Down, None), Err(AppError::Unavailable("database".to_owned())));
}
