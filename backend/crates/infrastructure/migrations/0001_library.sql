CREATE TABLE music_work (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE version (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    music_work_id uuid NOT NULL REFERENCES music_work (id) ON DELETE CASCADE,
    catalog_number integer NOT NULL UNIQUE CHECK (catalog_number > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX version_music_work_id ON version (music_work_id);
