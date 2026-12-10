-- Fills the library up to the scale limits of docs/architecture/README.md#規模上限: 5,000 music works with 4 versions each.
-- The E2E tests and the performance measurement run against this data.
INSERT INTO music_work (title)
SELECT format('Music work %s', lpad(n::text, 4, '0'))
FROM generate_series(1, 5000) AS n;

INSERT INTO version (music_work_id, catalog_number)
SELECT w.id, row_number() OVER (ORDER BY w.id, k)
FROM music_work w, generate_series(1, 4) AS k;

ANALYZE music_work, version;
