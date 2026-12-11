-- A file in the score file store, keyed by the SHA-256 of its content. `unused_since` is when the sweep first found
-- that no score file uses it; the sweep deletes the file 24 hours later.
CREATE TABLE stored_file (
    sha256 bytea PRIMARY KEY CHECK (octet_length(sha256) = 32),
    size bigint NOT NULL CHECK (size BETWEEN 1 AND 52428800),
    unused_since timestamptz
);

CREATE INDEX stored_file_unused_since ON stored_file (unused_since) WHERE unused_since IS NOT NULL;

-- A version has at most one score file for each score type and format; a new upload replaces it.
CREATE TABLE score_file (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    version_id uuid NOT NULL REFERENCES version (id) ON DELETE CASCADE,
    score_type text NOT NULL CHECK (score_type IN ('staff', 'numbered', 'chord', 'lead')),
    format text NOT NULL CHECK (format IN ('pdf')),
    sha256 bytea NOT NULL REFERENCES stored_file (sha256),
    uploaded_at timestamptz NOT NULL,
    UNIQUE (version_id, score_type, format)
);

CREATE INDEX score_file_sha256 ON score_file (sha256);
