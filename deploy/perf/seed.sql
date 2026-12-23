-- Adds to deploy/seed.sql what the filters of the search measurement match: one theme on each music work, and one score
-- file of each version. The score files have no content, so nothing else runs against this data.
INSERT INTO theme (name) VALUES ('perf filter');
INSERT INTO music_work_theme (music_work_id, theme_id) SELECT w.id, t.id FROM music_work w, theme t;

INSERT INTO stored_file (sha256, size) VALUES (sha256('perf'), 4);
INSERT INTO score_file (version_id, score_type, format, sha256, uploaded_at)
SELECT id, 'lead', 'pdf', sha256('perf'), now() FROM version;

ANALYZE theme, music_work_theme, search_document, stored_file, score_file;
