-- Fills the library up to the scale limits of docs/architecture/README.md#規模上限: 5,000 music works with 4 versions each,
-- and 5,000 people with one credit each.
-- The E2E tests and the performance measurement run against this data.
INSERT INTO music_work (title, subtitle)
SELECT format('Music work %s', lpad(n::text, 4, '0')), format('示範詩歌第%s首', n)
FROM generate_series(1, 5000) AS n;

-- Versions 1 and 2 of each work are translations, version 3 is an arrangement and version 4 is a recording.
-- The recording has no lyrics. The lyrics of the others are written for selah (docs/architecture/security.md#著作權).
INSERT INTO version (music_work_id, catalog_number, kind, language, musical_key, time_signature, bpm, copyright, lyrics)
SELECT w.id, row_number() OVER (ORDER BY w.id, k),
  (ARRAY['translation', 'translation', 'arrangement', 'recording'])[k],
  (ARRAY['zh-Hant', 'nan', 'en'])[k], (ARRAY['Eb', 'D', 'F#m'])[k], (ARRAY['3/4', '4/4', '6/8'])[k],
  (ARRAY[72, 80, 96])[k], format('Copyright of version %s', k),
  CASE
    WHEN k < 3 THEN jsonb_build_array(
      jsonb_build_object('kind', 'verse', 'label', 'V1', 'text',
        E'清晨的光照進小窗\n我把第一句歌輕輕地唱\n桌上的茶慢慢變涼\n窗外的鳥跟著我唱'),
      jsonb_build_object('kind', 'chorus', 'label', 'C', 'text',
        E'這是示範的歌，大家一起唱\n唱過早晨，唱過夜晚\n這是示範的歌，大家一起唱\n聲音很小，路還很長'),
      jsonb_build_object('kind', 'verse', 'label', 'V2', 'text',
        E'傍晚的雨落在屋簷\n我把第二句歌寫在紙上\n遠方的燈一盞一盞亮\n回家的人跟著我唱'),
      jsonb_build_object('kind', 'bridge', 'label', 'B', 'text', E'安靜一拍\n再唱一次'))
    WHEN k = 3 THEN jsonb_build_array(
      jsonb_build_object('kind', 'verse', 'label', 'V1', 'text',
        E'Early light upon the window\nSoftly now the first line starts\nTea is cooling on the table\nBirds outside pick up their parts'),
      jsonb_build_object('kind', 'chorus', 'label', 'C', 'text',
        E'This is only a sample chorus\nSing it early, sing it late\nThis is only a sample chorus\nThe road is long and we can wait'))
    ELSE '[]'
  END
FROM music_work w, generate_series(1, 4) AS k;

INSERT INTO person (name) SELECT format('示範作者%s', n) FROM generate_series(1, 5000) AS n;

INSERT INTO credit (person_id, role, music_work_id)
SELECT p.id, 'lyricist', w.id
FROM (SELECT id, row_number() OVER (ORDER BY id) AS n FROM person) AS p
JOIN (SELECT id, row_number() OVER (ORDER BY id) AS n FROM music_work) AS w USING (n);

ANALYZE music_work, version, search_document, person, credit;
