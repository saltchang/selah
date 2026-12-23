-- The previous release inserts members without a name, so the column stays nullable.
ALTER TABLE member ADD COLUMN display_name text CHECK (char_length(display_name) BETWEEN 1 AND 100);

CREATE TABLE church_settings (
    -- The primary key and its check keep the table at one row.
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    default_locale text NOT NULL DEFAULT 'zh-Hant-TW' CHECK (default_locale IN ('en', 'zh-Hant-TW'))
);
INSERT INTO church_settings DEFAULT VALUES;

-- An expired invitation keeps the status 'pending': the reader compares `expires_at` with its clock.
CREATE TABLE invitation (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
    role text NOT NULL CHECK (role IN ('administrator', 'editor', 'contributor', 'viewer')),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
    -- Null until the server mails a link or an administrator creates one.
    token_hash bytea UNIQUE CHECK (octet_length(token_hash) = 32),
    expires_at timestamptz NOT NULL,
    mail text NOT NULL CHECK (mail IN ('queued', 'sent', 'not_sent'))
);

CREATE UNIQUE INDEX invitation_pending_email ON invitation (email) WHERE status = 'pending';

-- A key that a member sent with a request that created an invitation. A key counts for 24 hours.
CREATE TABLE invitation_idempotency_key (
    member_id uuid NOT NULL REFERENCES member (id) ON DELETE CASCADE,
    key text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 255),
    invitation_id uuid NOT NULL REFERENCES invitation (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (member_id, key)
);

CREATE INDEX invitation_idempotency_key_invitation_id ON invitation_idempotency_key (invitation_id);

ALTER TABLE job ADD COLUMN invitation_id uuid REFERENCES invitation (id) ON DELETE CASCADE;
ALTER TABLE job DROP CONSTRAINT job_kind_check;
ALTER TABLE job ADD CONSTRAINT job_kind_check CHECK (kind IN ('send_sign_in_link', 'send_invitation'));
ALTER TABLE job ADD CONSTRAINT job_invitation_check
    CHECK ((kind = 'send_invitation') = (invitation_id IS NOT NULL));

CREATE INDEX job_invitation_id ON job (invitation_id);
