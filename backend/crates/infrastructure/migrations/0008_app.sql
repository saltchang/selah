-- The previous release inserts sessions without a client, so the column keeps a default.
ALTER TABLE session ADD COLUMN client text NOT NULL DEFAULT 'web' CHECK (client IN ('web', 'app'));

CREATE TABLE app_authorization (
    code_hash bytea PRIMARY KEY CHECK (octet_length(code_hash) = 32),
    member_id uuid NOT NULL REFERENCES member (id) ON DELETE CASCADE,
    code_challenge bytea NOT NULL CHECK (octet_length(code_challenge) = 32),
    expires_at timestamptz NOT NULL
);

CREATE INDEX app_authorization_member_id ON app_authorization (member_id);
CREATE INDEX app_authorization_expires_at ON app_authorization (expires_at);
