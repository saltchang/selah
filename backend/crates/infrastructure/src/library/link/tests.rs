use std::time::SystemTime;

use application::search::SearchRepository;
use domain::audit::AuditAction;
use domain::search::SearchText;
use sqlx::PgPool;

use super::*;
use crate::search::PgSearchRepository;

fn event() -> AuditEvent {
    AuditEvent {
        member: None,
        action: AuditAction::ThemeAdded,
        occurred_at: SystemTime::UNIX_EPOCH,
    }
}

fn name(text: &str) -> ThemeName {
    ThemeName::parse(text).unwrap()
}

fn passage(book: &str, start: (i64, Option<i64>), end: (Option<i64>, Option<i64>)) -> ScripturePassage {
    ScripturePassage::new(ScriptureBook::parse(book).unwrap(), start, end).unwrap()
}

async fn work(pool: &PgPool, title: &str) -> MusicWorkId {
    let id = sqlx::query_scalar!("INSERT INTO music_work (title) VALUES ($1) RETURNING id", title)
        .fetch_one(pool)
        .await
        .unwrap();
    MusicWorkId::new(id)
}

fn missing() -> MusicWorkId {
    MusicWorkId::new(Uuid::from_u128(1))
}

/// The titles that a search for the text finds, the best match first.
async fn found(pool: &PgPool, text: &str) -> Vec<String> {
    let text = SearchText::parse(text).unwrap();
    let hits = PgSearchRepository::new(pool.clone()).search(&text, None, 50).await;
    hits.unwrap().into_iter().map(|hit| hit.title).collect()
}

async fn themes_found(pool: &PgPool, text: &str) -> Vec<String> {
    let text = SearchText::parse(text).unwrap();
    let themes = PgSearchRepository::new(pool.clone()).themes(&text, 50).await;
    names(&themes.unwrap())
}

fn names(themes: &[Theme]) -> Vec<String> {
    themes.iter().map(|theme| theme.name.as_str().to_owned()).collect()
}

/// The details of the activity log records whose target is the work.
async fn details(pool: &PgPool, work: MusicWorkId) -> Vec<String> {
    sqlx::query_scalar!(
        r#"SELECT detail::text AS "detail!" FROM audit_event WHERE target_id = $1 ORDER BY id"#,
        work.as_uuid()
    )
    .fetch_all(pool)
    .await
    .unwrap()
}

#[sqlx::test]
async fn the_books_are_those_of_the_domain_in_the_same_order(pool: PgPool) {
    let codes = sqlx::query_scalar!("SELECT code FROM scripture_book ORDER BY position")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(codes, ScriptureBook::ALL.map(ScriptureBook::code));
}

#[sqlx::test]
async fn a_theme_is_shared_in_any_letter_case_and_leads_to_its_works(pool: PgPool) {
    let links = PgWorkLinkRepository::new(pool.clone());
    let [one, two] = [work(&pool, "One").await, work(&pool, "Two").await];
    let grace = links.add_theme(one, &name("Grace"), event()).await.unwrap();
    assert_eq!(links.add_theme(two, &name("GRACE"), event()).await.unwrap(), grace);
    assert_eq!(links.add_theme(one, &name("grace"), event()).await.unwrap(), grace);
    links.add_theme(one, &name("Faith"), event()).await.unwrap();

    assert_eq!(names(&links.themes().await.unwrap()), ["Faith", "Grace"]);
    assert_eq!(names(&links.themes_of(one).await.unwrap()), ["Faith", "Grace"]);
    assert_eq!(names(&links.themes_of(two).await.unwrap()), ["Grace"]);
    assert_eq!(
        details(&pool, one).await,
        [r#"{"theme": "Grace"}"#, r#"{"theme": "Faith"}"#]
    );

    let lists = async |theme: &str, after, count| -> Vec<MusicWorkId> {
        let works = links.works_with_theme(&name(theme), after, count).await.unwrap();
        works.into_iter().map(|work| work.id).collect()
    };
    assert_eq!(lists("gRace", None, 10).await, [one, two]);
    assert_eq!(lists("Grace", None, 1).await, [one]);
    assert_eq!(lists("Grace", Some(one), 10).await, [two]);
    assert_eq!(lists("Unknown", None, 10).await, []);
}

#[sqlx::test]
async fn a_search_finds_a_theme_and_its_works_until_it_is_removed(pool: PgPool) {
    let links = PgWorkLinkRepository::new(pool.clone());
    let [one, _] = [work(&pool, "One").await, work(&pool, "Amazing Grace").await];
    let grace = links.add_theme(one, &name("Grace"), event()).await.unwrap();
    assert_eq!(found(&pool, "grace").await, ["Amazing Grace", "One"]);
    assert_eq!(themes_found(&pool, "GRA").await, ["Grace"]);

    links.remove_theme(one, grace.id, event()).await.unwrap();
    links.remove_theme(one, grace.id, event()).await.unwrap();
    assert_eq!(links.themes_of(one).await, Ok(vec![]));
    assert_eq!(found(&pool, "grace").await, ["Amazing Grace"]);
    assert_eq!(themes_found(&pool, "grace").await, Vec::<String>::new());
    assert_eq!(details(&pool, one).await.len(), 2);
}

#[sqlx::test]
async fn a_changed_title_keeps_the_themes_and_books_in_the_search(pool: PgPool) {
    let links = PgWorkLinkRepository::new(pool.clone());
    let one = work(&pool, "One").await;
    links.add_theme(one, &name("恩典"), event()).await.unwrap();
    links
        .add_reference(one, passage("EPH", (2, None), (None, None)), event())
        .await
        .unwrap();
    sqlx::query!("UPDATE music_work SET title = 'Renamed'")
        .execute(&pool)
        .await
        .unwrap();
    for text in ["恩典", "以弗所", "ephesians", "renamed"] {
        assert_eq!(found(&pool, text).await, ["Renamed"], "{text}");
    }
}

#[sqlx::test]
async fn references_are_in_the_order_of_the_bible_and_stored_once(pool: PgPool) {
    let links = PgWorkLinkRepository::new(pool.clone());
    let one = work(&pool, "One").await;
    let verses = passage("EPH", (2, Some(8)), (None, Some(9)));
    let chapter = passage("PSA", (23, None), (None, None));
    let added = links.add_reference(one, verses, event()).await.unwrap();
    assert_eq!(links.add_reference(one, verses, event()).await.unwrap(), added);
    let psalm = links.add_reference(one, chapter, event()).await.unwrap();
    assert_eq!(links.add_reference(one, chapter, event()).await.unwrap(), psalm);
    assert_eq!(links.references_of(one).await.unwrap(), [psalm, added]);
    assert_eq!(found(&pool, "以弗所書").await, ["One"]);

    links.remove_reference(one, added.id, event()).await.unwrap();
    links.remove_reference(one, added.id, event()).await.unwrap();
    assert_eq!(links.references_of(one).await.unwrap(), [psalm]);
    assert_eq!(found(&pool, "以弗所書").await, Vec::<String>::new());
    assert_eq!(found(&pool, "詩篇").await, ["One"]);
    let [verses, chapter] = ["EPH 2:8-2:9", "PSA 23-23"].map(|text| format!(r#"{{"scripture_reference": "{text}"}}"#));
    assert_eq!(details(&pool, one).await, [verses.clone(), chapter, verses]);
}

#[sqlx::test]
async fn related_works_list_each_other_until_the_relation_ends(pool: PgPool) {
    let links = PgWorkLinkRepository::new(pool.clone());
    let [one, two] = [work(&pool, "One").await, work(&pool, "Two").await];
    let pair = |work, other| RelatedPair::new(work, other).unwrap();
    assert_eq!(
        links.relate(pair(two, one), event()).await.unwrap().unwrap().title,
        "One"
    );
    assert_eq!(
        links.relate(pair(one, two), event()).await.unwrap().unwrap().title,
        "Two"
    );
    assert_eq!(links.related_to(one).await.unwrap()[0].id, two);
    assert_eq!(links.related_to(two).await.unwrap()[0].id, one);

    links.unrelate(one, two, event()).await.unwrap();
    links.unrelate(two, one, event()).await.unwrap();
    assert_eq!(links.related_to(one).await, Ok(vec![]));
    assert_eq!(links.related_to(two).await, Ok(vec![]));
    assert_eq!(
        (details(&pool, one).await.len(), details(&pool, two).await.len()),
        (1, 1)
    );
}

#[sqlx::test]
async fn an_unknown_work_is_not_found(pool: PgPool) {
    let links = PgWorkLinkRepository::new(pool.clone());
    let one = work(&pool, "One").await;
    let chapter = passage("PSA", (23, None), (None, None));
    let not_found = Err(AppError::NotFound);
    assert_eq!(links.themes_of(missing()).await.map(drop), not_found);
    assert_eq!(links.references_of(missing()).await.map(drop), not_found);
    assert_eq!(links.related_to(missing()).await.map(drop), not_found);
    assert_eq!(
        links.add_theme(missing(), &name("Grace"), event()).await.map(drop),
        not_found
    );
    assert_eq!(
        links.add_reference(missing(), chapter, event()).await.map(drop),
        not_found
    );
    let pair = |work, other| RelatedPair::new(work, other).unwrap();
    assert_eq!(links.relate(pair(missing(), one), event()).await.map(drop), not_found);
    assert_eq!(links.relate(pair(one, missing()), event()).await, Ok(None));
    assert_eq!(links.themes().await, Ok(vec![]));
}

/// Without the lock on the work, each of the two transactions writes a document that lacks the other's theme.
#[sqlx::test]
async fn themes_added_at_the_same_time_are_both_found(pool: PgPool) {
    let links = PgWorkLinkRepository::new(pool.clone());
    let one = work(&pool, "One").await;
    let [grace, faith] = [name("Grace"), name("Faith")];
    let (first, second) = tokio::join!(
        links.add_theme(one, &grace, event()),
        links.add_theme(one, &faith, event())
    );
    assert!(first.is_ok() && second.is_ok());
    assert_eq!(found(&pool, "grace").await, ["One"]);
    assert_eq!(found(&pool, "faith").await, ["One"]);
}

#[sqlx::test]
async fn a_closed_pool_is_unavailable(pool: PgPool) {
    pool.close().await;
    let error = PgWorkLinkRepository::new(pool).themes().await.unwrap_err();
    assert!(matches!(error, AppError::Unavailable(_)), "{error:?}");
}
