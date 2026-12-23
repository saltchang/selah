ALTER TABLE version
    ADD COLUMN kind text NOT NULL DEFAULT 'translation' CHECK (kind IN ('translation', 'arrangement', 'recording')),
    ADD COLUMN language text,
    ADD COLUMN musical_key text,
    ADD COLUMN time_signature text,
    ADD COLUMN bpm integer CHECK (bpm BETWEEN 20 AND 400),
    ADD COLUMN copyright text CHECK (char_length(copyright) BETWEEN 1 AND 10000),
    ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0);

-- What the action changed, such as the old and the new catalog number of a version.
ALTER TABLE audit_event ADD COLUMN detail jsonb;
