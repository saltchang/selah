#!/usr/bin/env bash
# Creates the migration role and the app role of docs/architecture/security.md#資料庫-role, and the selah database
# that the migration role owns. Each role gets its own password. PostgreSQL runs it once, when it creates an empty data directory.
set -euo pipefail

psql --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  --set migrator_password="$SELAH_MIGRATOR_PASSWORD" --set app_password="$SELAH_APP_PASSWORD" <<'SQL'
CREATE ROLE selah_migrator LOGIN PASSWORD :'migrator_password';
CREATE ROLE selah_app LOGIN PASSWORD :'app_password';
CREATE DATABASE selah OWNER selah_migrator;
REVOKE ALL ON DATABASE selah FROM PUBLIC;
GRANT CONNECT ON DATABASE selah TO selah_app;
REVOKE ALL ON DATABASE postgres FROM PUBLIC;
REVOKE ALL ON DATABASE template1 FROM PUBLIC;
SQL
