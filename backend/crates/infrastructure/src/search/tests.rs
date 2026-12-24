use domain::search::SearchFilters;
use sqlx::Executor;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};

use super::*;

/// Adds a work with these catalog numbers.
async fn insert(pool: &PgPool, title: &str, subtitle: Option<&str>, catalog_numbers: &[i32]) -> MusicWorkId {
    let work: Uuid = sqlx::query_scalar("INSERT INTO music_work (title, subtitle) VALUES ($1, $2) RETURNING id")
        .bind(title)
        .bind(subtitle)
        .fetch_one(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO version (music_work_id, catalog_number, language)
         SELECT $1, number, 'en' FROM unnest($2::integer[]) AS number",
    )
    .bind(work)
    .bind(catalog_numbers)
    .execute(pool)
    .await
    .unwrap();
    MusicWorkId::new(work)
}

fn about(text: &str) -> SearchQuery {
    SearchQuery::new(SearchText::parse(text).ok(), None, SearchFilters::default()).unwrap()
}

async fn hits_of(pool: &PgPool, query: &SearchQuery) -> Vec<SearchHit> {
    PgSearchRepository::new(pool.clone())
        .search(query, None, 51)
        .await
        .unwrap()
}

async fn hits(pool: &PgPool, text: &str) -> Vec<SearchHit> {
    hits_of(pool, &about(text)).await
}

fn titles_and_numbers(hits: &[SearchHit]) -> Vec<(String, Vec<u32>)> {
    let numbers = |hit: &SearchHit| hit.versions.iter().map(|version| version.catalog_number).collect();
    hits.iter().map(|hit| (hit.title.clone(), numbers(hit))).collect()
}

/// The title and the catalog numbers of each hit.
async fn found(pool: &PgPool, text: &str) -> Vec<(String, Vec<u32>)> {
    titles_and_numbers(&hits(pool, text).await)
}

async fn titles(pool: &PgPool, text: &str) -> Vec<String> {
    found(pool, text).await.into_iter().map(|(title, _)| title).collect()
}

#[sqlx::test]
async fn finds_a_work_by_adjacent_characters_of_its_title_or_subtitle(pool: PgPool) {
    insert(&pool, "奇異恩典", Some("何等甘甜"), &[1, 2]).await;
    insert(&pool, "恩典奇妙", None, &[3]).await;
    insert(&pool, "異國的奇事", None, &[4]).await;
    assert_eq!(found(&pool, "奇異").await, [("奇異恩典".to_owned(), vec![1, 2])]);
    assert_eq!(titles(&pool, "甘甜").await, ["奇異恩典"]);
    assert_eq!(titles(&pool, "恩典").await, ["奇異恩典", "恩典奇妙"]);
    assert_eq!(titles(&pool, "典何").await, Vec::<String>::new());
}

#[sqlx::test]
async fn finds_a_latin_word_in_any_letter_case(pool: PgPool) {
    insert(&pool, "Amazing Grace", None, &[1]).await;
    insert(&pool, "Größer 聖哉", None, &[2]).await;
    for text in ["grace", "GRACE", "gra", "amazing g"] {
        assert_eq!(titles(&pool, text).await, ["Amazing Grace"], "{text}");
    }
    assert_eq!(titles(&pool, "GRÖß").await, ["Größer 聖哉"]);
    assert_eq!(titles(&pool, "race").await, Vec::<String>::new());
}

#[sqlx::test]
async fn the_exact_catalog_number_comes_first(pool: PgPool) {
    insert(&pool, "Longer number", None, &[120, 121]).await;
    insert(&pool, "Psalm 12", None, &[7]).await;
    insert(&pool, "Exact number", None, &[5, 12, 122]).await;
    let expected = [
        ("Exact number".to_owned(), vec![12, 122]),
        ("Psalm 12".to_owned(), vec![7]),
        ("Longer number".to_owned(), vec![120, 121]),
    ];
    assert_eq!(found(&pool, "12").await, expected);
}

#[sqlx::test]
async fn the_exact_catalog_number_is_the_first_version_of_a_matching_title(pool: PgPool) {
    insert(&pool, "Psalm 12", None, &[5, 12]).await;
    assert_eq!(found(&pool, "12").await, [("Psalm 12".to_owned(), vec![12, 5])]);
}

#[sqlx::test]
async fn the_whole_title_in_any_letter_case_comes_before_a_part_of_a_title(pool: PgPool) {
    insert(&pool, "Grace upon grace", None, &[1]).await;
    insert(&pool, "Hymn", Some("grace"), &[2]).await;
    insert(&pool, "Grace", Some("恩典"), &[3]).await;
    insert(&pool, "GRACE", None, &[4]).await;
    assert_eq!(
        titles(&pool, "grace").await,
        ["Grace", "GRACE", "Grace upon grace", "Hymn"]
    );
}

#[sqlx::test]
async fn symbols_match_only_themselves(pool: PgPool) {
    insert(&pool, r#"100% a_b "q" it's \x"#, None, &[1]).await;
    insert(&pool, "100 aXb q its x", None, &[2]).await;
    for text in [
        "%",
        "_",
        "\"",
        "'",
        "\\",
        "100%",
        "a_b",
        "\"q\"",
        "it's",
        "\\x",
        "% a_b \"q\"",
    ] {
        assert_eq!(titles(&pool, text).await, [r#"100% a_b "q" it's \x"#], "{text}");
    }
    for text in ["&", "!", ":*", "' | '", "-", "!'-'"] {
        assert_eq!(titles(&pool, text).await, Vec::<String>::new(), "{text}");
    }
}

#[sqlx::test]
async fn a_work_without_versions_is_a_hit_without_versions(pool: PgPool) {
    let work = insert(&pool, "聖哉", None, &[]).await;
    let expected = SearchHit {
        key: SearchKey { rank: 2, work },
        title: "聖哉".to_owned(),
        subtitle: None,
        versions: vec![],
    };
    assert_eq!(hits(&pool, "聖").await, [expected]);
}

#[sqlx::test]
async fn the_next_page_starts_after_the_last_hit(pool: PgPool) {
    insert(&pool, "Number", None, &[3]).await;
    insert(&pool, "Title 3", None, &[4]).await;
    insert(&pool, "Longer", None, &[30]).await;
    let repository = PgSearchRepository::new(pool);
    let text = about("3");
    let mut after = None;
    for expected in ["Number", "Title 3", "Longer"] {
        let page = repository.search(&text, after, 1).await.unwrap();
        assert_eq!(
            page.iter().map(|hit| hit.title.as_str()).collect::<Vec<_>>(),
            [expected]
        );
        after = page.last().map(|hit| hit.key);
    }
    assert_eq!(repository.search(&text, after, 1).await, Ok(vec![]));
}

/// The server of the previous release writes the tables without knowing of the documents.
#[sqlx::test]
async fn a_search_finds_a_changed_work_and_version_by_their_current_content_only(pool: PgPool) {
    insert(&pool, "奇異恩典", Some("何等甘甜"), &[1]).await;
    pool.execute("UPDATE music_work SET title = 'Amazing Grace', subtitle = '副標題'")
        .await
        .unwrap();
    pool.execute("UPDATE version SET catalog_number = 23").await.unwrap();
    for text in ["奇異", "甘甜", "1"] {
        assert_eq!(titles(&pool, text).await, Vec::<String>::new(), "{text}");
    }
    for text in ["grace", "副標題", "23"] {
        assert_eq!(
            found(&pool, text).await,
            [("Amazing Grace".to_owned(), vec![23])],
            "{text}"
        );
    }
}

/// Sets the lyrics of the version with the catalog number to sections with these texts.
async fn sing(pool: &PgPool, catalog_number: i32, texts: &[&str]) {
    sqlx::query(
        "UPDATE version SET lyrics = (SELECT jsonb_agg(jsonb_build_object('kind', 'verse', 'label', 'V', 'text', text))
             FROM unnest($2::text[]) AS text)
         WHERE catalog_number = $1",
    )
    .bind(catalog_number)
    .bind(texts)
    .execute(pool)
    .await
    .unwrap();
}

/// The catalog number and the excerpt of each version of each hit.
async fn excerpts(pool: &PgPool, text: &str) -> Vec<(u32, Option<String>)> {
    let hits = hits(pool, text).await;
    let versions = hits.into_iter().flat_map(|hit| hit.versions);
    versions
        .map(|version| (version.catalog_number, version.lyrics_excerpt))
        .collect()
}

#[sqlx::test]
async fn lyrics_match_after_titles_and_numbers_with_an_excerpt(pool: PgPool) {
    insert(&pool, "Lyrics", None, &[1, 2]).await;
    insert(&pool, "清晨的光", None, &[3]).await;
    sing(&pool, 1, &["清晨的光\n照進小窗", "再唱一次"]).await;
    assert_eq!(titles(&pool, "清晨").await, ["清晨的光", "Lyrics"]);
    let whole = Some("清晨的光 照進小窗 再唱一次".to_owned());
    assert_eq!(excerpts(&pool, "清晨").await, [(3, None), (1, whole.clone())]);
    for across_lines in ["光 照進", "小窗 再唱"] {
        assert_eq!(
            excerpts(&pool, across_lines).await,
            [(1, whole.clone())],
            "{across_lines}"
        );
    }
    sing(&pool, 1, &["傍晚的雨"]).await;
    assert_eq!(titles(&pool, "照進").await, Vec::<String>::new());
    assert_eq!(excerpts(&pool, "傍晚").await, [(1, Some("傍晚的雨".to_owned()))]);
}

#[sqlx::test]
async fn finds_the_versions_whose_lyrics_match_in_the_order_of_the_results(pool: PgPool) {
    insert(&pool, "Paper Boats", None, &[1]).await;
    insert(&pool, "Two", None, &[5, 4, 3]).await;
    insert(&pool, "Three", None, &[2]).await;
    sing(&pool, 1, &["No match"]).await;
    let long = format!("{}Paper\nBoats{}", "a ".repeat(40), " b".repeat(40));
    for number in [2, 4, 5] {
        sing(&pool, number, &[&long]).await;
    }
    let repository = PgSearchRepository::new(pool.clone());
    let text = SearchText::parse("paper  boats").unwrap();
    let lyrics = repository.lyrics(&text, 10).await.unwrap();
    let numbers = |hits: &[LyricsHit]| hits.iter().map(|hit| hit.catalog_number).collect::<Vec<_>>();
    let results = hits(&pool, "paper  boats").await;
    let of_lyrics = results.iter().filter(|hit| hit.key.rank == 6);
    let in_results: Vec<u32> = of_lyrics
        .flat_map(|hit| hit.versions.iter().map(|version| version.catalog_number))
        .collect();
    assert_eq!(numbers(&lyrics), in_results);
    assert_eq!(numbers(&lyrics).len(), 3);
    assert_eq!(numbers(&repository.lyrics(&text, 2).await.unwrap()), in_results[..2]);

    let four = lyrics.into_iter().find(|hit| hit.catalog_number == 4).unwrap();
    let version = results.iter().flat_map(|hit| &hit.versions);
    let expected = LyricsHit {
        version: version.clone().find(|version| version.catalog_number == 4).unwrap().id,
        title: "Two".to_owned(),
        catalog_number: 4,
        language: Some("en".to_owned()),
        excerpt: format!("…{}Paper Boats{}…", "a ".repeat(15), " b".repeat(15)),
    };
    assert_eq!(four, expected);
}

#[sqlx::test]
async fn issue_119_a_repeated_search_for_lyrics_keeps_a_plan_for_its_text(
    options: PgPoolOptions,
    connect: PgConnectOptions,
) {
    let pool = options.max_connections(1).connect_with(connect).await.unwrap();
    let repository = PgSearchRepository::new(pool.clone());
    let text = SearchText::parse("grace").unwrap();
    // PostgreSQL can choose one plan for every text from the sixth run of a statement on.
    for _ in 0..6 {
        repository.lyrics(&text, 3).await.unwrap();
    }
    let plans: (i64, i64) = sqlx::query_as(
        "SELECT generic_plans, custom_plans FROM pg_prepared_statements WHERE strpos(statement, $1) > 0",
    )
    .bind("FROM search_document")
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(plans, (0, 6));
}

#[test]
fn issue_119_only_a_text_that_is_one_token_skips_the_comparison_with_the_content() {
    let one_token = |text| is_one_token(&SearchText::parse(text).unwrap());
    for text in ["music", "MUSIC", "12", "唱", "詩歌", "㐀鿿", "豈\u{faff}"] {
        assert!(one_token(text), "{text}");
    }
    for text in ["奇異恩", "詩a", "amazing grace", "a-b", "é", "%", "、", "ㄕ"] {
        assert!(!one_token(text), "{text}");
    }
}

#[sqlx::test]
async fn a_phrase_of_lyrics_matches_with_the_spaces_that_the_page_shows(pool: PgPool) {
    insert(&pool, "Lyrics", None, &[1]).await;
    for (lyrics, whole) in [
        ("青石板路　慢慢走過", "青石板路 慢慢走過"),
        ("paper boats  drifting", "paper boats drifting"),
        ("paper\u{a0}boats", "paper boats"),
        ("paper\u{202f}\u{2007}boats", "paper boats"),
    ] {
        sing(&pool, 1, &[lyrics]).await;
        for text in [lyrics, whole] {
            assert_eq!(excerpts(&pool, text).await, [(1, Some(whole.to_owned()))], "{text}");
        }
    }
}

#[sqlx::test]
async fn finds_lyrics_by_the_start_of_a_word_that_is_longer_than_a_token(pool: PgPool) {
    insert(&pool, "Lyrics", None, &[1]).await;
    sing(&pool, 1, &["x".repeat(10_000).as_str()]).await;
    assert_eq!(titles(&pool, &"x".repeat(200)).await, ["Lyrics"]);
}

#[sqlx::test]
async fn an_excerpt_of_a_matching_title_shows_only_the_versions_whose_lyrics_match(pool: PgPool) {
    insert(&pool, "Grace", None, &[1, 2]).await;
    let text = format!("{}GRACE{}", "a ".repeat(40), " b".repeat(40));
    sing(&pool, 2, &[&text]).await;
    let cut = format!("…{}GRACE{}…", "a ".repeat(15), " b".repeat(15));
    assert_eq!(excerpts(&pool, "grace").await, [(1, None), (2, Some(cut))]);
}

#[sqlx::test(migrations = false)]
async fn an_upgrade_writes_the_document_of_each_existing_work_and_version(pool: PgPool) {
    let migrations = sqlx::migrate!();
    let (before, search): (Vec<_>, Vec<_>) = migrations.iter().partition(|migration| migration.version < 13);
    for migration in before {
        pool.execute(migration.sql.clone()).await.unwrap();
    }
    pool.execute(
        "WITH work AS (INSERT INTO music_work (title, subtitle) VALUES ('奇異恩典', '何等甘甜') RETURNING id)
         INSERT INTO version (music_work_id, catalog_number) SELECT id, 5 FROM work",
    )
    .await
    .unwrap();
    for migration in search {
        pool.execute(migration.sql.clone()).await.unwrap();
    }
    for text in ["奇異", "甘甜", "5"] {
        assert_eq!(found(&pool, text).await, [("奇異恩典".to_owned(), vec![5])], "{text}");
    }
}

/// Adds a person whom the music work, or the version with the catalog number, credits.
async fn credit(pool: &PgPool, name: &str, work: MusicWorkId, catalog_number: Option<i32>) {
    sqlx::query(
        "WITH person AS (INSERT INTO person (name) VALUES ($1) RETURNING id)
         INSERT INTO credit (person_id, role, music_work_id, version_id)
         SELECT id, CASE WHEN $3::integer IS NULL THEN 'lyricist' ELSE 'arranger' END,
             CASE WHEN $3 IS NULL THEN $2::uuid END, (SELECT id FROM version WHERE catalog_number = $3)
         FROM person",
    )
    .bind(name)
    .bind(work.as_uuid())
    .bind(catalog_number)
    .execute(pool)
    .await
    .unwrap();
}

#[sqlx::test]
async fn the_works_that_credit_a_matching_person_come_after_titles_then_themes_then_lyrics(pool: PgPool) {
    insert(&pool, "A Song", None, &[7]).await;
    sing(&pool, 7, &["Newton sang"]).await;
    let of_work = insert(&pool, "Amazing Grace", None, &[1, 2]).await;
    let of_version = insert(&pool, "Glorious Things", None, &[3, 4]).await;
    let both = insert(&pool, "Newton's Hymn", None, &[5]).await;
    credit(&pool, "John Newton", of_work, None).await;
    credit(&pool, "Newton Smith", of_version, Some(4)).await;
    credit(&pool, "Newton Jones", both, None).await;
    let of_theme = insert(&pool, "One", None, &[6]).await;
    sqlx::query(
        "WITH added AS (INSERT INTO theme (name) VALUES ('Newton') RETURNING id)
         INSERT INTO music_work_theme (music_work_id, theme_id) SELECT $1, id FROM added",
    )
    .bind(of_theme.as_uuid())
    .execute(&pool)
    .await
    .unwrap();
    let expected = [
        ("Newton's Hymn".to_owned(), vec![5]),
        ("Amazing Grace".to_owned(), vec![1, 2]),
        ("Glorious Things".to_owned(), vec![4]),
        ("One".to_owned(), vec![6]),
        ("A Song".to_owned(), vec![7]),
    ];
    assert_eq!(found(&pool, "newton").await, expected);
    let ranks: Vec<u8> = hits(&pool, "newton").await.iter().map(|hit| hit.key.rank).collect();
    assert_eq!(ranks, [2, 4, 4, 5, 6]);
}

#[sqlx::test]
async fn finds_people_by_name_with_the_whole_name_first(pool: PgPool) {
    let repository = PgSearchRepository::new(pool.clone());
    for name in ["John Newton", "Newton", "Ann Newton", "Newman", "約翰牛頓"] {
        sqlx::query("INSERT INTO person (name) VALUES ($1)")
            .bind(name)
            .execute(&pool)
            .await
            .unwrap();
    }
    let names = async |text, count| -> Vec<String> {
        let text = SearchText::parse(text).unwrap();
        let people = repository.people(&text, count).await.unwrap();
        people.into_iter().map(|person| person.name).collect()
    };
    assert_eq!(names("newton", 20).await, ["Newton", "Ann Newton", "John Newton"]);
    assert_eq!(names("newton", 1).await, ["Newton"]);
    assert_eq!(names("牛頓", 20).await, ["約翰牛頓"]);
}

#[sqlx::test]
async fn a_closed_pool_is_unavailable(pool: PgPool) {
    pool.close().await;
    let text = SearchText::parse("a").unwrap();
    let repository = PgSearchRepository::new(pool);
    let error = repository.search(&about("a"), None, 1).await.unwrap_err();
    assert!(matches!(error, AppError::Unavailable(_)), "{error:?}");
    let error = repository.filter_options().await.unwrap_err();
    assert!(matches!(error, AppError::Unavailable(_)), "{error:?}");
    let error = repository.people(&text, 1).await.unwrap_err();
    assert!(matches!(error, AppError::Unavailable(_)), "{error:?}");
    let error = repository.lyrics(&text, 1).await.unwrap_err();
    assert!(matches!(error, AppError::Unavailable(_)), "{error:?}");
}

#[sqlx::test]
async fn finds_a_theme_that_a_work_has_and_its_works_after_those_with_the_text_in_the_title(pool: PgPool) {
    let one = insert(&pool, "One", None, &[1]).await;
    insert(&pool, "Amazing Grace", None, &[2]).await;
    let ids: Vec<Uuid> = sqlx::query_scalar("INSERT INTO theme (name) VALUES ('Grace'), ('Gratitude') RETURNING id")
        .fetch_all(&pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO music_work_theme (music_work_id, theme_id) VALUES ($1, $2)")
        .bind(one.as_uuid())
        .bind(ids[0])
        .execute(&pool)
        .await
        .unwrap();

    assert_eq!(titles(&pool, "grace").await, ["Amazing Grace", "One"]);
    let themes = PgSearchRepository::new(pool)
        .themes(&SearchText::parse("GRA").unwrap(), 50)
        .await;
    let grace = ThemeHit {
        id: ThemeId::new(ids[0]),
        name: "Grace".to_owned(),
    };
    assert_eq!(themes, Ok(vec![grace]));
}

/// Three works with one theme each, and the versions that the tests of the filters narrow.
async fn library(pool: &PgPool) {
    insert(pool, "Morning", None, &[1, 2, 3]).await;
    insert(pool, "Evening", None, &[4]).await;
    insert(pool, "Noon", None, &[]).await;
    pool.execute(
        "UPDATE version SET musical_key = v.musical_key, time_signature = v.time_signature, bpm = v.bpm,
             language = v.language
         FROM (VALUES (1, 'D', '4/4', 60, 'zh-Hant'), (2, 'Eb', '12/8', 90, 'zh-Hant'), (3, 'D', '3/4', 120, 'en'),
             (4, 'D', '4/4', NULL, NULL)) AS v (catalog_number, musical_key, time_signature, bpm, language)
         WHERE version.catalog_number = v.catalog_number;
         INSERT INTO theme (name) VALUES ('Light'), ('grace'), ('Unused');
         INSERT INTO music_work_theme (music_work_id, theme_id)
         SELECT w.id, t.id FROM music_work w
         JOIN theme t ON (w.title, t.name) IN (('Morning', 'Light'), ('Evening', 'grace'), ('Noon', 'Light'));
         INSERT INTO stored_file (sha256, size) VALUES (decode(repeat('ab', 32), 'hex'), 1);
         INSERT INTO score_file (version_id, score_type, format, sha256, uploaded_at)
         SELECT id, CASE catalog_number WHEN 1 THEN 'staff' ELSE 'chord' END, 'pdf', decode(repeat('ab', 32), 'hex'),
             now()
         FROM version WHERE catalog_number IN (1, 3)",
    )
    .await
    .unwrap();
}

fn owned(values: &[&str]) -> Vec<String> {
    values.iter().map(|&value| value.to_owned()).collect()
}

fn filtered(filters: SearchFilters) -> SearchQuery {
    SearchQuery::new(None, None, filters).unwrap()
}

#[sqlx::test]
async fn filters_alone_find_the_versions_that_meet_all_of_them_and_their_works(pool: PgPool) {
    library(&pool).await;
    let none = SearchFilters::default;
    let d = || SearchFilters {
        keys: owned(&["D"]),
        ..none()
    };
    for (name, filters, expected) in [
        ("key", d(), vec![("Morning", vec![1, 3]), ("Evening", vec![4])]),
        (
            "either key",
            SearchFilters {
                keys: owned(&["Eb", "G"]),
                ..none()
            },
            vec![("Morning", vec![2])],
        ),
        (
            "key and language",
            SearchFilters {
                languages: owned(&["zh-Hant"]),
                ..d()
            },
            vec![("Morning", vec![1])],
        ),
        (
            "BPM, with both ends",
            SearchFilters {
                min_bpm: Some(60),
                max_bpm: Some(90),
                ..none()
            },
            vec![("Morning", vec![1, 2])],
        ),
        (
            "time signature",
            SearchFilters {
                time_signatures: owned(&["3/4", "12/8"]),
                ..none()
            },
            vec![("Morning", vec![2, 3])],
        ),
        (
            "score type",
            SearchFilters {
                score_types: owned(&["chord"]),
                ..none()
            },
            vec![("Morning", vec![3])],
        ),
        (
            "theme, also of a work without versions",
            SearchFilters {
                themes: owned(&["LIGHT"]),
                ..none()
            },
            vec![("Morning", vec![1, 2, 3]), ("Noon", vec![])],
        ),
        (
            "theme and key",
            SearchFilters {
                themes: owned(&["Grace"]),
                ..d()
            },
            vec![("Evening", vec![4])],
        ),
        (
            "nothing",
            SearchFilters {
                languages: owned(&["zh"]),
                ..none()
            },
            vec![],
        ),
    ] {
        let expected: Vec<_> = expected
            .into_iter()
            .map(|(title, numbers)| (title.to_owned(), numbers))
            .collect();
        let hits = hits_of(&pool, &filtered(filters)).await;
        assert_eq!(titles_and_numbers(&hits), expected, "{name}");
    }
}

#[sqlx::test]
async fn filters_narrow_the_versions_that_a_text_finds(pool: PgPool) {
    library(&pool).await;
    sing(&pool, 2, &["the evening light"]).await;
    let found = async |text: &str, key: &str| {
        let filters = SearchFilters {
            keys: owned(&[key]),
            ..SearchFilters::default()
        };
        let query = SearchQuery::new(SearchText::parse(text).ok(), None, filters).unwrap();
        let hits = hits_of(&pool, &query).await;
        let ranks: Vec<u8> = hits.iter().map(|hit| hit.key.rank).collect();
        (titles_and_numbers(&hits), ranks)
    };
    assert_eq!(
        found("morning", "D").await,
        (vec![("Morning".to_owned(), vec![1, 3])], vec![1])
    );
    assert_eq!(
        found("evening", "Eb").await,
        (vec![("Morning".to_owned(), vec![2])], vec![6])
    );
    assert_eq!(found("2", "D").await, (vec![], vec![]));
}

#[sqlx::test]
async fn a_type_of_result_leaves_out_the_other_matches_of_a_work(pool: PgPool) {
    insert(&pool, "Grace", None, &[1, 2]).await;
    insert(&pool, "Song", None, &[3]).await;
    for number in [2, 3] {
        sing(&pool, number, &["grace"]).await;
    }
    let found = async |only| {
        let query = SearchQuery::new(SearchText::parse("grace").ok(), Some(only), SearchFilters::default());
        let hits = hits_of(&pool, &query.unwrap()).await;
        let versions = hits.into_iter().flat_map(|hit| hit.versions);
        versions
            .map(|version| (version.catalog_number, version.lyrics_excerpt.is_some()))
            .collect::<Vec<_>>()
    };
    assert_eq!(found(ResultType::Work).await, [(1, false), (2, false)]);
    assert_eq!(found(ResultType::Lyrics).await, [(2, true), (3, true)]);
}

#[sqlx::test]
async fn the_next_page_of_filtered_works_starts_after_the_last_hit(pool: PgPool) {
    library(&pool).await;
    let repository = PgSearchRepository::new(pool);
    let query = filtered(SearchFilters {
        keys: owned(&["D"]),
        ..SearchFilters::default()
    });
    let first = repository.search(&query, None, 1).await.unwrap();
    let next = repository.search(&query, Some(first[0].key), 2).await.unwrap();
    assert_eq!(titles_and_numbers(&first), [("Morning".to_owned(), vec![1, 3])]);
    assert_eq!(titles_and_numbers(&next), [("Evening".to_owned(), vec![4])]);
}

#[sqlx::test]
async fn offers_only_the_values_that_the_library_has(pool: PgPool) {
    let repository = PgSearchRepository::new(pool.clone());
    assert_eq!(repository.filter_options().await, Ok(FilterOptions::default()));
    library(&pool).await;
    let expected = FilterOptions {
        keys: owned(&["D", "Eb"]),
        time_signatures: owned(&["3/4", "4/4", "12/8"]),
        languages: owned(&["en", "zh-Hant"]),
        score_types: owned(&["chord", "staff"]),
        themes: owned(&["grace", "Light"]),
        bpm: Some((60, 120)),
    };
    assert_eq!(repository.filter_options().await, Ok(expected));
}
