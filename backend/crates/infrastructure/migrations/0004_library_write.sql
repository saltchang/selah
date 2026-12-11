ALTER TABLE music_work ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0);

ALTER TABLE audit_event ADD COLUMN target_id uuid;

-- A key that a member sent with a request that created a music work. A key counts for 24 hours.
CREATE TABLE idempotency_key (
    member_id uuid NOT NULL REFERENCES member (id) ON DELETE CASCADE,
    key text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 255),
    music_work_id uuid NOT NULL REFERENCES music_work (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (member_id, key)
);

CREATE INDEX idempotency_key_music_work_id ON idempotency_key (music_work_id);
