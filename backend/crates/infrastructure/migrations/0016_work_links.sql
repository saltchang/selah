CREATE TABLE theme (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 50)
);

-- Two names that differ only in letter case name the same theme.
CREATE UNIQUE INDEX theme_name ON theme (lower(name));

CREATE TABLE music_work_theme (
    music_work_id uuid NOT NULL REFERENCES music_work (id) ON DELETE CASCADE,
    theme_id uuid NOT NULL REFERENCES theme (id) ON DELETE CASCADE,
    PRIMARY KEY (music_work_id, theme_id)
);

CREATE INDEX music_work_theme_theme_id ON music_work_theme (theme_id, music_work_id);

-- The books of the Bible by USFM code, in the order of the canon. A search finds a work by both names.
CREATE TABLE scripture_book (
    code text PRIMARY KEY,
    position smallint NOT NULL UNIQUE,
    name_zh text NOT NULL,
    name_en text NOT NULL
);

INSERT INTO scripture_book (position, code, name_zh, name_en) VALUES
    (1, 'GEN', '創世記', 'Genesis'),
    (2, 'EXO', '出埃及記', 'Exodus'),
    (3, 'LEV', '利未記', 'Leviticus'),
    (4, 'NUM', '民數記', 'Numbers'),
    (5, 'DEU', '申命記', 'Deuteronomy'),
    (6, 'JOS', '約書亞記', 'Joshua'),
    (7, 'JDG', '士師記', 'Judges'),
    (8, 'RUT', '路得記', 'Ruth'),
    (9, '1SA', '撒母耳記上', '1 Samuel'),
    (10, '2SA', '撒母耳記下', '2 Samuel'),
    (11, '1KI', '列王紀上', '1 Kings'),
    (12, '2KI', '列王紀下', '2 Kings'),
    (13, '1CH', '歷代志上', '1 Chronicles'),
    (14, '2CH', '歷代志下', '2 Chronicles'),
    (15, 'EZR', '以斯拉記', 'Ezra'),
    (16, 'NEH', '尼希米記', 'Nehemiah'),
    (17, 'EST', '以斯帖記', 'Esther'),
    (18, 'JOB', '約伯記', 'Job'),
    (19, 'PSA', '詩篇', 'Psalms'),
    (20, 'PRO', '箴言', 'Proverbs'),
    (21, 'ECC', '傳道書', 'Ecclesiastes'),
    (22, 'SNG', '雅歌', 'Song of Songs'),
    (23, 'ISA', '以賽亞書', 'Isaiah'),
    (24, 'JER', '耶利米書', 'Jeremiah'),
    (25, 'LAM', '耶利米哀歌', 'Lamentations'),
    (26, 'EZK', '以西結書', 'Ezekiel'),
    (27, 'DAN', '但以理書', 'Daniel'),
    (28, 'HOS', '何西阿書', 'Hosea'),
    (29, 'JOL', '約珥書', 'Joel'),
    (30, 'AMO', '阿摩司書', 'Amos'),
    (31, 'OBA', '俄巴底亞書', 'Obadiah'),
    (32, 'JON', '約拿書', 'Jonah'),
    (33, 'MIC', '彌迦書', 'Micah'),
    (34, 'NAM', '那鴻書', 'Nahum'),
    (35, 'HAB', '哈巴谷書', 'Habakkuk'),
    (36, 'ZEP', '西番雅書', 'Zephaniah'),
    (37, 'HAG', '哈該書', 'Haggai'),
    (38, 'ZEC', '撒迦利亞書', 'Zechariah'),
    (39, 'MAL', '瑪拉基書', 'Malachi'),
    (40, 'MAT', '馬太福音', 'Matthew'),
    (41, 'MRK', '馬可福音', 'Mark'),
    (42, 'LUK', '路加福音', 'Luke'),
    (43, 'JHN', '約翰福音', 'John'),
    (44, 'ACT', '使徒行傳', 'Acts'),
    (45, 'ROM', '羅馬書', 'Romans'),
    (46, '1CO', '哥林多前書', '1 Corinthians'),
    (47, '2CO', '哥林多後書', '2 Corinthians'),
    (48, 'GAL', '加拉太書', 'Galatians'),
    (49, 'EPH', '以弗所書', 'Ephesians'),
    (50, 'PHP', '腓立比書', 'Philippians'),
    (51, 'COL', '歌羅西書', 'Colossians'),
    (52, '1TH', '帖撒羅尼迦前書', '1 Thessalonians'),
    (53, '2TH', '帖撒羅尼迦後書', '2 Thessalonians'),
    (54, '1TI', '提摩太前書', '1 Timothy'),
    (55, '2TI', '提摩太後書', '2 Timothy'),
    (56, 'TIT', '提多書', 'Titus'),
    (57, 'PHM', '腓利門書', 'Philemon'),
    (58, 'HEB', '希伯來書', 'Hebrews'),
    (59, 'JAS', '雅各書', 'James'),
    (60, '1PE', '彼得前書', '1 Peter'),
    (61, '2PE', '彼得後書', '2 Peter'),
    (62, '1JN', '約翰一書', '1 John'),
    (63, '2JN', '約翰二書', '2 John'),
    (64, '3JN', '約翰三書', '3 John'),
    (65, 'JUD', '猶大書', 'Jude'),
    (66, 'REV', '啟示錄', 'Revelation');

-- A range of one book. Both verses are null when the range holds whole chapters.
CREATE TABLE scripture_reference (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    music_work_id uuid NOT NULL REFERENCES music_work (id) ON DELETE CASCADE,
    book text NOT NULL REFERENCES scripture_book (code),
    start_chapter smallint NOT NULL CHECK (start_chapter > 0),
    start_verse smallint CHECK (start_verse > 0),
    end_chapter smallint NOT NULL,
    end_verse smallint,
    CHECK ((start_verse IS NULL) = (end_verse IS NULL)),
    CHECK ((start_chapter, coalesce(start_verse, 0)) <= (end_chapter, coalesce(end_verse, 0))),
    UNIQUE NULLS NOT DISTINCT (music_work_id, book, start_chapter, start_verse, end_chapter, end_verse)
);

-- One row for each two related works, so neither can list the other alone.
CREATE TABLE related_work (
    lower_id uuid NOT NULL REFERENCES music_work (id) ON DELETE CASCADE,
    higher_id uuid NOT NULL REFERENCES music_work (id) ON DELETE CASCADE,
    PRIMARY KEY (lower_id, higher_id),
    CHECK (lower_id < higher_id)
);

CREATE INDEX related_work_higher_id ON related_work (higher_id);

-- An empty line separates the title and the subtitle from the themes and the books, because a match in the title ranks
-- higher. The document of a work without themes and books stays the same, so no document is written again here.
CREATE OR REPLACE VIEW search_source AS
    SELECT w.id AS target_id, w.id AS music_work_id, NULL::uuid AS version_id,
        concat_ws(E'\n\n',
            concat_ws(E'\n', w.title, w.subtitle),
            (SELECT string_agg(t.name, E'\n' ORDER BY t.name)
             FROM music_work_theme mt JOIN theme t ON t.id = mt.theme_id
             WHERE mt.music_work_id = w.id),
            (SELECT string_agg(b.name_zh || E'\n' || b.name_en, E'\n' ORDER BY b.position)
             FROM scripture_book b
             WHERE b.code IN (SELECT r.book FROM scripture_reference r WHERE r.music_work_id = w.id))
        ) AS content
    FROM music_work w
    UNION ALL
    SELECT id, music_work_id, id, catalog_number::text
    FROM version;

-- Writes the document of the work that a theme or a scripture reference was added to or removed from. It locks the work
-- first, so of two changes at the same time the second one reads what the first one wrote.
CREATE FUNCTION write_linked_search_document() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    work uuid := coalesce(NEW.music_work_id, OLD.music_work_id);
BEGIN
    PERFORM 1 FROM music_work WHERE id = work FOR NO KEY UPDATE;
    UPDATE search_document d SET content = s.content
    FROM search_source s
    WHERE d.target_id = work AND s.target_id = work AND d.content <> s.content;
    RETURN NULL;
END
$$;

CREATE TRIGGER search_document AFTER INSERT OR DELETE ON music_work_theme
FOR EACH ROW EXECUTE FUNCTION write_linked_search_document();

CREATE TRIGGER search_document AFTER INSERT OR DELETE ON scripture_reference
FOR EACH ROW EXECUTE FUNCTION write_linked_search_document();
