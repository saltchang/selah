-- When the member last verified their identity in the session. NULL, which the server of the previous release writes,
-- stands for `created_at`.
ALTER TABLE session ADD COLUMN authenticated_at timestamptz;

-- The authentication time of the web session that authorized the App. NULL, which the server of the previous release
-- writes, leaves the App session without one.
ALTER TABLE app_authorization ADD COLUMN authenticated_at timestamptz;

-- A re-authentication has a member and no name. The server of the previous release takes it for a sign-in, and then
-- signs the same member in, in the browser that started it.
ALTER TABLE passkey_attempt DROP CONSTRAINT passkey_attempt_check;
ALTER TABLE passkey_attempt ADD CONSTRAINT passkey_attempt_name_needs_member
    CHECK (name IS NULL OR member_id IS NOT NULL);
