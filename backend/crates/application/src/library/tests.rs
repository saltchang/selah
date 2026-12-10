use std::sync::Mutex;

use domain::library::WorkTitle;
use uuid::Uuid;

use super::*;
use crate::page::Limit;
use crate::test_support::block_on;

struct InMemory {
    works: Vec<MusicWorkSummary>,
    asked: Mutex<Vec<(Option<MusicWorkId>, usize)>>,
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
}

struct Down;

impl MusicWorkRepository for Down {
    fn list(&self, _: Option<MusicWorkId>, _: usize) -> PortFuture<'_, Vec<MusicWorkSummary>> {
        Box::pin(async { Err(AppError::Unavailable("database".to_owned())) })
    }
}

fn work(n: u128) -> MusicWorkSummary {
    MusicWorkSummary {
        id: MusicWorkId::new(Uuid::from_u128(n)),
        title: WorkTitle::parse(&format!("Work {n}")).unwrap(),
        version_count: 1,
    }
}

fn library(count: u128) -> InMemory {
    InMemory {
        works: (1..=count).map(work).collect(),
        asked: Mutex::new(Vec::new()),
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
