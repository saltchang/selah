-- A revoked session stays until it expires, so the server can tell the device to delete its offline storage.
ALTER TABLE session ADD COLUMN revoked_at timestamptz;
