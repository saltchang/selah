-- Fills the library up to the scale limits of docs/architecture/README.md#規模上限: 5,000 music works with 4 versions each,
-- and 5,000 people with one credit each.
-- The E2E tests and the performance measurement run against this data.
INSERT INTO music_work (title, subtitle)
SELECT format('Music work %s', lpad(n::text, 4, '0')), format('示範詩歌第%s首', n)
FROM generate_series(1, 5000) AS n;

-- Versions 1 and 2 of each work are translations, version 3 is an arrangement and version 4 is a recording.
INSERT INTO version (music_work_id, catalog_number, kind, language, musical_key, time_signature, bpm, copyright)
SELECT w.id, row_number() OVER (ORDER BY w.id, k),
  (ARRAY['translation', 'translation', 'arrangement', 'recording'])[k],
  (ARRAY['zh-Hant', 'nan', 'en'])[k], (ARRAY['Eb', 'D', 'F#m'])[k], (ARRAY['3/4', '4/4', '6/8'])[k],
  (ARRAY[72, 80, 96])[k], format('Copyright of version %s', k)
FROM music_work w, generate_series(1, 4) AS k;

INSERT INTO person (name) SELECT format('示範作者%s', n) FROM generate_series(1, 5000) AS n;

INSERT INTO credit (person_id, role, music_work_id)
SELECT p.id, 'lyricist', w.id
FROM (SELECT id, row_number() OVER (ORDER BY id) AS n FROM person) AS p
JOIN (SELECT id, row_number() OVER (ORDER BY id) AS n FROM music_work) AS w USING (n);

ANALYZE music_work, version, search_document, person, credit;
