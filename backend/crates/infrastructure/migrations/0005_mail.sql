CREATE TABLE sign_in_attempt (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    browser_hash bytea NOT NULL UNIQUE CHECK (octet_length(browser_hash) = 32),
    email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
    link_hash bytea UNIQUE CHECK (octet_length(link_hash) = 32),
    expires_at timestamptz NOT NULL,
    used_at timestamptz
);

-- Each kind of job has its own column for what it works on, so a foreign key keeps the reference valid.
CREATE TABLE job (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    kind text NOT NULL CHECK (kind IN ('send_sign_in_link')),
    sign_in_attempt_id uuid REFERENCES sign_in_attempt (id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'failed')),
    tries integer NOT NULL DEFAULT 0 CHECK (tries >= 0),
    -- '-infinity' makes a new job due at once by every worker's clock.
    run_at timestamptz NOT NULL DEFAULT '-infinity',
    last_error text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((kind = 'send_sign_in_link') = (sign_in_attempt_id IS NOT NULL))
);

CREATE INDEX sign_in_attempt_expires_at ON sign_in_attempt (expires_at);
CREATE INDEX job_due ON job (run_at) WHERE status = 'pending';
CREATE INDEX job_sign_in_attempt_id ON job (sign_in_attempt_id);
