ALTER TABLE music_work
    ADD COLUMN subtitle text CHECK (char_length(subtitle) BETWEEN 1 AND 200),
    ADD COLUMN year integer CHECK (year BETWEEN 1 AND 9999),
    ADD COLUMN background text CHECK (char_length(background) BETWEEN 1 AND 10000),
    ADD COLUMN interpretation text CHECK (char_length(interpretation) BETWEEN 1 AND 10000);
