-- The sections of the lyrics in their order, each with `kind`, `label` and `text`. The server writes them as a whole.
ALTER TABLE version
    ADD COLUMN lyrics jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(lyrics) = 'array');

-- Returns the same tokens for titles, names and numbers as before, in a time that grows with the length of the text,
-- not with its square, because `substr` reads a text from its start. Lyrics hold up to 10,000 characters.
-- A longer word keeps its first 255 characters, because a tsvector refuses a long one and a search text has at most 200.
CREATE OR REPLACE FUNCTION search_tokens(content text) RETURNS tsvector
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
    SELECT coalesce(array_to_tsvector(array_agg(token)), '')
    FROM (
        SELECT unnest(CASE WHEN next ~ '^[㐀-鿿豈-﫿]$' THEN ARRAY[character, character || next] ELSE ARRAY[character] END) AS token
        FROM (
            SELECT character, lead(character) OVER (ORDER BY place) AS next
            FROM string_to_table(content, NULL) WITH ORDINALITY AS characters (character, place)
        ) AS pairs
        WHERE character ~ '^[㐀-鿿豈-﫿]$'
        UNION ALL
        SELECT left((regexp_matches(lower(content COLLATE "C"), '[a-z0-9]+', 'g'))[1], 255)
    ) AS tokens
$$;

-- One space for each run of spaces and line breaks. The class lists what `\s` of JavaScript matches, because the web
-- client marks the text by it, and `\s` of PostgreSQL depends on the locale and leaves out the no-break space.
CREATE FUNCTION single_spaced(content text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
    SELECT regexp_replace(content, '[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g')
$$;

-- The lyrics are apart from `content`, because the server of the previous release takes each match in `content` of a
-- version for a match of its catalog number. A line break is a space, so a phrase matches across two lines.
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
        ) AS content,
        '' AS lyrics
    FROM music_work w
    UNION ALL
    SELECT id, music_work_id, id, catalog_number::text,
        coalesce((
            SELECT string_agg(single_spaced(section ->> 'text'), ' ' ORDER BY place)
            FROM jsonb_array_elements(version.lyrics) WITH ORDINALITY AS sections (section, place)
        ), '')
    FROM version;

ALTER TABLE search_document ADD COLUMN lyrics text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION write_search_document() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO search_document (target_id, music_work_id, version_id, content, lyrics)
    SELECT target_id, music_work_id, version_id, content, lyrics FROM search_source WHERE target_id = NEW.id
    ON CONFLICT (target_id) DO UPDATE SET content = EXCLUDED.content, lyrics = EXCLUDED.lyrics
        WHERE (search_document.content, search_document.lyrics) <> (EXCLUDED.content, EXCLUDED.lyrics);
    RETURN NULL;
END
$$;

CREATE OR REPLACE TRIGGER search_document AFTER INSERT OR UPDATE OF catalog_number, lyrics ON version
FOR EACH ROW EXECUTE FUNCTION write_search_document();

CREATE INDEX search_document_lyrics_tokens ON search_document USING gin (search_tokens(lyrics));

ANALYZE search_document;
