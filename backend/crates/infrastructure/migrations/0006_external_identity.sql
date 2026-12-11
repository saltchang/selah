CREATE TABLE external_identity (
    provider text NOT NULL CHECK (provider IN ('google')),
    subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 255),
    member_id uuid NOT NULL REFERENCES member (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (provider, subject)
);

CREATE INDEX external_identity_member_id ON external_identity (member_id);

CREATE TABLE provider_sign_in_attempt (
    browser_hash bytea PRIMARY KEY CHECK (octet_length(browser_hash) = 32),
    provider text NOT NULL CHECK (provider IN ('google')),
    state text NOT NULL CHECK (char_length(state) BETWEEN 1 AND 128),
    nonce text NOT NULL CHECK (char_length(nonce) BETWEEN 1 AND 128),
    verifier text NOT NULL CHECK (char_length(verifier) BETWEEN 43 AND 128),
    expires_at timestamptz NOT NULL
);

CREATE INDEX provider_sign_in_attempt_expires_at ON provider_sign_in_attempt (expires_at);
