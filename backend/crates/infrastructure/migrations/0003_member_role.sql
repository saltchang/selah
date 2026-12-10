-- Every member before this migration is an administrator, because `selah create-admin` was the only way to add one.
ALTER TABLE member
    ADD COLUMN role text NOT NULL DEFAULT 'administrator'
        CHECK (role IN ('administrator', 'editor', 'contributor', 'viewer'));
ALTER TABLE member ALTER COLUMN role DROP DEFAULT;
