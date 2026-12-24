-- The versions that each member opened last. The server keeps a limited number of rows for each member.
CREATE TABLE recent_version (
    member_id uuid NOT NULL REFERENCES member (id) ON DELETE CASCADE,
    version_id uuid NOT NULL REFERENCES version (id) ON DELETE CASCADE,
    opened_at timestamptz NOT NULL,
    PRIMARY KEY (member_id, version_id)
);

CREATE INDEX recent_version_version_id ON recent_version (version_id);
