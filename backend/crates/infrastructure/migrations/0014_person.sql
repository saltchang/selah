CREATE TABLE person (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX person_tokens ON person USING gin (search_tokens(name));

-- A music work has lyricists and composers, and a version has translators and arrangers. `target_id` is the ID of the
-- music work or of the version.
CREATE TABLE credit (
    person_id uuid NOT NULL REFERENCES person (id) ON DELETE CASCADE,
    role text NOT NULL,
    music_work_id uuid REFERENCES music_work (id) ON DELETE CASCADE,
    version_id uuid REFERENCES version (id) ON DELETE CASCADE,
    target_id uuid NOT NULL GENERATED ALWAYS AS (coalesce(music_work_id, version_id)) STORED,
    PRIMARY KEY (person_id, role, target_id),
    CHECK (num_nonnulls(music_work_id, version_id) = 1),
    CHECK (role IN ('lyricist', 'composer') AND music_work_id IS NOT NULL
        OR role IN ('translator', 'arranger') AND version_id IS NOT NULL)
);

CREATE INDEX credit_music_work_id ON credit (music_work_id) WHERE music_work_id IS NOT NULL;
CREATE INDEX credit_version_id ON credit (version_id) WHERE version_id IS NOT NULL;

-- A key that a member sent with a request that created a person. A key counts for 24 hours.
CREATE TABLE person_idempotency_key (
    member_id uuid NOT NULL REFERENCES member (id) ON DELETE CASCADE,
    key text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 255),
    person_id uuid NOT NULL REFERENCES person (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (member_id, key)
);

CREATE INDEX person_idempotency_key_person_id ON person_idempotency_key (person_id);
