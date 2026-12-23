CREATE TABLE passkey (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    member_id uuid NOT NULL REFERENCES member (id) ON DELETE CASCADE,
    credential_id bytea NOT NULL UNIQUE CHECK (octet_length(credential_id) BETWEEN 1 AND 1023),
    -- The COSE public key as JSON.
    public_key text NOT NULL,
    -- How many times the authenticator says that it used the passkey. The counter has 32 bits.
    uses bigint NOT NULL CHECK (uses BETWEEN 0 AND 4294967295),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    created_at timestamptz NOT NULL,
    last_used_at timestamptz
);

CREATE INDEX passkey_member_id ON passkey (member_id);

-- A challenge that waits for the answer of one browser. A registration has a member and the name of the new passkey; a
-- sign-in has neither.
CREATE TABLE passkey_attempt (
    browser_hash bytea PRIMARY KEY CHECK (octet_length(browser_hash) = 32),
    member_id uuid REFERENCES member (id) ON DELETE CASCADE,
    name text CHECK (char_length(name) BETWEEN 1 AND 100),
    state text NOT NULL,
    expires_at timestamptz NOT NULL,
    CHECK ((member_id IS NULL) = (name IS NULL))
);

CREATE INDEX passkey_attempt_member_id ON passkey_attempt (member_id);
CREATE INDEX passkey_attempt_expires_at ON passkey_attempt (expires_at);
