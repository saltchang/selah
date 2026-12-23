-- The tokens of a text: each CJK character, each pair of adjacent CJK characters and each lowercase Latin word or number.
CREATE FUNCTION search_tokens(content text) RETURNS tsvector
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
    SELECT coalesce(array_to_tsvector(array_agg(token)), '')
    FROM (
        SELECT substr(content, i, size) AS token
        FROM generate_series(1, length(content)) AS i, generate_series(1, 2) AS size
        WHERE substr(content, i, size) ~ ('^[㐀-鿿豈-﫿]{' || size || '}$')
        UNION ALL
        SELECT (regexp_matches(lower(content COLLATE "C"), '[a-z0-9]+', 'g'))[1]
    ) AS tokens
$$;

-- Matches each document that can contain the text, so a search still compares the text itself. A word matches from its
-- start. A text without tokens, such as `%`, matches every document, because no document has the token `-`.
CREATE FUNCTION search_query(content text) RETURNS tsquery
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
    SELECT coalesce(string_agg(CASE WHEN token ~ '^[a-z0-9]' THEN token || ':*' ELSE token END, ' & '), '!''-''')::tsquery
    FROM unnest(tsvector_to_array(search_tokens(content))) AS token
$$;

-- What a member can find a music work or a version by, with one text per line. An issue that makes more of the library
-- searchable changes this view and the triggers, and writes the documents again.
CREATE VIEW search_source AS
    SELECT id AS target_id, id AS music_work_id, NULL::uuid AS version_id, concat_ws(E'\n', title, subtitle) AS content
    FROM music_work
    UNION ALL
    SELECT id, music_work_id, id, catalog_number::text
    FROM version;

-- One document of each music work and each version. `target_id` is the ID of the version, or of the work without one.
CREATE TABLE search_document (
    target_id uuid PRIMARY KEY,
    music_work_id uuid NOT NULL REFERENCES music_work (id) ON DELETE CASCADE,
    version_id uuid UNIQUE REFERENCES version (id) ON DELETE CASCADE,
    content text NOT NULL
);

-- Triggers write the documents, because the server of the previous release also writes works and versions on this schema,
-- during the upgrade and after a return to its image. They exist before the documents of the existing data are written,
-- and they lock the tables, so no write falls between the two. The function has the rights of its owner, because the
-- writes that waited for this migration run before `selah migrate` grants the app role its rights on the new table.
CREATE FUNCTION write_search_document() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO search_document (target_id, music_work_id, version_id, content)
    SELECT target_id, music_work_id, version_id, content FROM search_source WHERE target_id = NEW.id
    ON CONFLICT (target_id) DO UPDATE SET content = EXCLUDED.content
        WHERE search_document.content <> EXCLUDED.content;
    RETURN NULL;
END
$$;

CREATE TRIGGER search_document AFTER INSERT OR UPDATE OF title, subtitle ON music_work
FOR EACH ROW EXECUTE FUNCTION write_search_document();

CREATE TRIGGER search_document AFTER INSERT OR UPDATE OF catalog_number ON version
FOR EACH ROW EXECUTE FUNCTION write_search_document();

INSERT INTO search_document (target_id, music_work_id, version_id, content)
SELECT target_id, music_work_id, version_id, content FROM search_source;

CREATE INDEX search_document_music_work_id ON search_document (music_work_id);
CREATE INDEX search_document_tokens ON search_document USING gin (search_tokens(content));

ANALYZE search_document;
