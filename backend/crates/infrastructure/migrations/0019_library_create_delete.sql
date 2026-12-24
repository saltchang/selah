-- The version that the request with the key created, when the request created only a version. `content_hash` is the
-- SHA-256 hash of the request, and is absent for a key that an earlier release stored.
ALTER TABLE idempotency_key
    ADD COLUMN version_id uuid REFERENCES version (id) ON DELETE CASCADE,
    ADD COLUMN content_hash bytea;

CREATE INDEX idempotency_key_version_id ON idempotency_key (version_id);
