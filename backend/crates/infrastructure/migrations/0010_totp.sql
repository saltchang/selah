-- The TOTP secret of a member, encrypted with `auth.totp_key`: a format number of 1 byte, a nonce of 24 bytes, the
-- secret of 20 bytes and a tag of 16 bytes. TOTP is enabled when `enabled_at` is set. A TOTP code works only when its
-- time step is later than `last_time_step`.
CREATE TABLE totp (
    member_id uuid PRIMARY KEY REFERENCES member (id) ON DELETE CASCADE,
    sealed_secret bytea NOT NULL CHECK (octet_length(sealed_secret) = 61),
    enabled_at timestamptz,
    last_time_step bigint NOT NULL DEFAULT 0
);

-- The recovery codes that the member has not used.
CREATE TABLE recovery_code (
    member_id uuid NOT NULL REFERENCES totp (member_id) ON DELETE CASCADE,
    code_hash bytea NOT NULL CHECK (octet_length(code_hash) = 32),
    PRIMARY KEY (member_id, code_hash)
);

-- A sign-in that passed the first factor and waits for a TOTP code. It is not a session, so it authenticates no request.
CREATE TABLE pending_sign_in (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    member_id uuid NOT NULL REFERENCES member (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL
);

CREATE INDEX pending_sign_in_member_id ON pending_sign_in (member_id);
CREATE INDEX pending_sign_in_created_at ON pending_sign_in (created_at);
