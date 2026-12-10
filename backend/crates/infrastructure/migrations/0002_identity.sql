CREATE TABLE member (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    email text NOT NULL UNIQUE CHECK (char_length(email) BETWEEN 3 AND 254),
    password_hash text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE setup_link (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    member_id uuid NOT NULL REFERENCES member (id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    used_at timestamptz
);

CREATE INDEX setup_link_member_id ON setup_link (member_id);

CREATE TABLE session (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    member_id uuid NOT NULL REFERENCES member (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    last_used_at timestamptz NOT NULL
);

CREATE INDEX session_member_id ON session (member_id);

CREATE TABLE audit_event (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    member_id uuid REFERENCES member (id),
    action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 100),
    occurred_at timestamptz NOT NULL
);
