use domain::search::{SearchFilters, VersionHit};
use domain::shared::{PersonId, ThemeId, VersionId};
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
        _: &'a SearchQuery,
        after: Option<SearchKey>,
        count: usize,
    ) -> PortFuture<'a, Vec<SearchHit>> {
        let hits = (1..=3).map(hit).filter(|hit| after.is_none_or(|after| hit.key > after));
        let hits = hits.take(count).collect();
        Box::pin(async { Ok(hits) })
    }

    fn themes<'a>(&'a self, _: &'a SearchText, count: usize) -> PortFuture<'a, Vec<ThemeHit>> {
        assert!([Limit::MAX.get(), SUGGESTION_COUNT].contains(&count));
        Box::pin(async { Ok(vec![theme()]) })
    }

    fn people<'a>(&'a self, _: &'a SearchText, count: usize) -> PortFuture<'a, Vec<PersonHit>> {
        assert!([PEOPLE_COUNT, SUGGESTION_COUNT].contains(&count));
        Box::pin(async { Ok(vec![person()]) })
    }

    fn lyrics<'a>(&'a self, _: &'a SearchText, count: usize) -> PortFuture<'a, Vec<LyricsHit>> {
        assert_eq!(count, SUGGESTION_COUNT);
        Box::pin(async { Ok(vec![lyrics()]) })
    }

    fn filter_options(&self) -> PortFuture<'_, FilterOptions> {
        Box::pin(async { Ok(options()) })
    }
}

fn options() -> FilterOptions {
    FilterOptions {
        bpm: Some((60, 90)),
        ..FilterOptions::default()
    }
}

fn person() -> PersonHit {
    PersonHit {
        id: PersonId::new(Uuid::from_u128(9)),
        name: "Worker".to_owned(),
    }
}

fn lyrics() -> LyricsHit {
    LyricsHit {
        version: VersionId::new(Uuid::from_u128(10)),
        title: "Work 9".to_owned(),
        catalog_number: 9,
        language: None,
        excerpt: "they work".to_owned(),
    }
}

struct Down;

impl SearchRepository for Down {
    fn search<'a>(&'a self, _: &'a SearchQuery, _: Option<SearchKey>, _: usize) -> PortFuture<'a, Vec<SearchHit>> {
        Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
    }

    fn themes<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<ThemeHit>> {
        Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
    }

    fn people<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<PersonHit>> {
        Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
    }

    fn lyrics<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<LyricsHit>> {
        Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
    }

    fn filter_options(&self) -> PortFuture<'_, FilterOptions> {
        Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
    }
}

fn page(repository: &dyn SearchRepository, after: Option<SearchKey>) -> Result<SearchResults, AppError> {
    page_of(repository, None, after)
}

fn page_of(
    repository: &dyn SearchRepository,
    only: Option<ResultType>,
    after: Option<SearchKey>,
) -> Result<SearchResults, AppError> {
    let limit = Limit::new(2).unwrap();
    let text = SearchText::parse("work").ok();
    let query = SearchQuery::new(text, only, SearchFilters::default()).unwrap();
    block_on(search(repository, &query, PageRequest { after, limit }))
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

/// Finds one work of each rank from 0, and nothing else. Each work has versions 7, 12 and 120.
struct Ranked(std::ops::Range<u8>);

impl SearchRepository for Ranked {
    fn search<'a>(
        &'a self,
        query: &'a SearchQuery,
        _: Option<SearchKey>,
        count: usize,
    ) -> PortFuture<'a, Vec<SearchHit>> {
        assert_eq!((query.only(), count), (Some(ResultType::Work), SUGGESTION_COUNT));
        let version = |catalog_number| VersionHit {
            id: VersionId::new(Uuid::from_u128(u128::from(catalog_number))),
            catalog_number,
            kind: "original".to_owned(),
            language: None,
            key: None,
            lyrics_excerpt: None,
        };
        let ranked = |rank: u8| SearchHit {
            key: SearchKey { rank, ..hit(1).key },
            versions: [7, 12, 120].map(version).to_vec(),
            ..hit(1)
        };
        let hits = self.0.clone().map(ranked).collect();
        Box::pin(async { Ok(hits) })
    }

    fn themes<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<ThemeHit>> {
        Box::pin(async { Ok(vec![]) })
    }

    fn people<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<PersonHit>> {
        Box::pin(async { Ok(vec![]) })
    }

    fn lyrics<'a>(&'a self, _: &'a SearchText, _: usize) -> PortFuture<'a, Vec<LyricsHit>> {
        Box::pin(async { Ok(vec![]) })
    }

    fn filter_options(&self) -> PortFuture<'_, FilterOptions> {
        Box::pin(async { Ok(options()) })
    }
}

fn suggestions(repository: &dyn SearchRepository, text: &str) -> Result<Suggestions, AppError> {
    block_on(suggest(repository, &SearchText::parse(text).unwrap()))
}

#[test]
fn suggests_matches_of_each_kind() {
    let suggested = suggestions(&Three, "work").unwrap();
    let titles: Vec<_> = suggested.works.iter().map(|work| work.title.as_str()).collect();
    assert_eq!(titles, ["Work 1", "Work 2", "Work 3"]);
    assert_eq!(
        (suggested.people, suggested.themes, suggested.lyrics),
        (vec![person()], vec![theme()], vec![lyrics()])
    );
}

#[test]
fn suggests_a_work_by_its_title_or_with_the_catalog_number_that_matches() {
    let numbers = |ranks| -> Vec<Option<u32>> {
        let works = suggestions(&Ranked(ranks), "12").unwrap().works;
        works.into_iter().map(|work| work.catalog_number).collect()
    };
    assert_eq!(numbers(0..4), [Some(12), None, None, Some(12)]);
    assert_eq!(numbers(3..6), [Some(12)]);
    assert_eq!(numbers(4..7), []);
}

#[test]
fn a_failing_repository_fails_the_suggestions() {
    assert_eq!(
        suggestions(&Down, "work"),
        Err(AppError::Unavailable("database".to_owned()))
    );
}

#[test]
fn a_page_of_one_type_has_only_that_type() {
    let counts = |only| {
        let page = page_of(&Three, Some(only), None).unwrap();
        (page.themes.len(), page.people.len(), page.works.items.len())
    };
    assert_eq!(counts(ResultType::Theme), (1, 0, 0));
    assert_eq!(counts(ResultType::Person), (0, 1, 0));
    assert_eq!(counts(ResultType::Work), (0, 0, 2));
    assert_eq!(counts(ResultType::Lyrics), (0, 0, 2));
}

#[test]
fn reads_the_values_to_filter_by() {
    assert_eq!(block_on(filter_options(&Three)), Ok(options()));
    assert_eq!(
        block_on(filter_options(&Down)),
        Err(AppError::Unavailable("database".to_owned()))
    );
}
