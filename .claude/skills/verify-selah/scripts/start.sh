#!/usr/bin/env bash
# Usage: start.sh <state dir> [http port] [metrics port] [postgres port] [smtp port] [mailpit port] [mock Google port]
# With MAILPIT_BIN set to the Mailpit binary, it also starts Mailpit as the test SMTP server and gives selah its address.
# SELAH_REQUIRE_MFA=true starts a server that requires MFA. The default lets an administrator sign in with a password only.
set -euo pipefail

state=$(realpath -m "${1:?state dir}")
http_port=${2:-18080}
metrics_port=${3:-19090}
pg_port=${4:-15432}
smtp_port=${5:-11025}
mailpit_port=${6:-18025}
oidc_port=${7:-18090}
require_mfa=${SELAH_REQUIRE_MFA:-false}
# selah refuses a SELAH_ variable that is not a configuration key.
unset SELAH_REQUIRE_MFA
: "${PG_BIN:?set PG_BIN to the directory holding initdb and pg_ctl}"

mkdir -p "$state"
"$PG_BIN/initdb" --pgdata "$state/pg" --username postgres --auth trust --locale C.UTF-8 --encoding UTF8 >"$state/initdb.log"
printf "port = %s\nunix_socket_directories = '%s'\nlisten_addresses = '127.0.0.1'\n" \
  "$pg_port" "$state" >>"$state/pg/postgresql.conf"
"$PG_BIN/pg_ctl" --pgdata "$state/pg" --log "$state/postgres.log" --wait start >/dev/null
psql() { "$PG_BIN/psql" --quiet --set ON_ERROR_STOP=1 --host 127.0.0.1 --port "$pg_port" --username postgres "$@"; }
PATH="$PG_BIN:$PATH" PGHOST=127.0.0.1 PGPORT="$pg_port" POSTGRES_USER=postgres SELAH_MIGRATOR_PASSWORD=migrator SELAH_APP_PASSWORD=app \
  bash deploy/postgres/init.sh >/dev/null

app_url="postgres://selah_app@127.0.0.1:$pg_port/selah"
SELAH_DATABASE__URL="$app_url" SELAH_DATABASE__MIGRATION_URL="postgres://selah_migrator@127.0.0.1:$pg_port/selah" \
  target/release/selah migrate >"$state/migrate.jsonl" 2>&1
psql --dbname selah --file deploy/seed.sql

# env -i: the caller's SELAH_ variables, such as the SELAH_URL of `pnpm e2e`, are not configuration keys.
printf '#!/bin/sh\nexec env -i SELAH_DATABASE__URL=%s SELAH_HTTP__PUBLIC_URL=http://localhost:%s %s/target/release/selah create-admin "$@"\n' \
  "$app_url" "$http_port" "$PWD" >"$state/create-admin"
chmod +x "$state/create-admin"

# frontend/apps/web/e2e/oidc-mock.ts stands in for Google.
OIDC_MOCK_PORT="$oidc_port" node frontend/apps/web/e2e/oidc-mock.ts >"$state/oidc-mock.log" 2>&1 &
echo $! >"$state/oidc-mock.pid"
curl --silent --fail --retry 10 --retry-all-errors --retry-delay 1 --output /dev/null \
  "http://127.0.0.1:$oidc_port/.well-known/openid-configuration"

smtp=()
if [[ -n ${MAILPIT_BIN:-} ]]; then
  "$MAILPIT_BIN" --smtp "127.0.0.1:$smtp_port" --listen "127.0.0.1:$mailpit_port" >"$state/mailpit.log" 2>&1 &
  echo $! >"$state/mailpit.pid"
  smtp=(SELAH_SMTP__HOST=127.0.0.1 SELAH_SMTP__PORT="$smtp_port"
    SELAH_SMTP__TLS=none SELAH_SMTP__FROM="selah <selah@selah.test>")
fi

env "${smtp[@]}" SELAH_DATABASE__URL="$app_url" \
  SELAH_HTTP__ADDR="127.0.0.1:$http_port" \
  SELAH_HTTP__PUBLIC_URL="http://localhost:$http_port" \
  SELAH_AUTH__TOTP_KEY="$(target/release/selah generate-key)" \
  SELAH_AUTH__REQUIRE_MFA="$require_mfa" \
  SELAH_AUTH__GOOGLE__CLIENT_ID=selah-e2e \
  SELAH_AUTH__GOOGLE__CLIENT_SECRET=selah-e2e-secret \
  SELAH_AUTH__GOOGLE__ISSUER="http://127.0.0.1:$oidc_port" \
  SELAH_METRICS__ADDR="127.0.0.1:$metrics_port" \
  SELAH_WEB__DIR=frontend/apps/web/dist \
  SELAH_STORAGE__DIR="$state/score-files" \
  target/release/selah serve >"$state/selah.jsonl" 2>&1 &
echo $! >"$state/selah.pid"

curl --silent --show-error --fail --retry 30 --retry-all-errors --retry-delay 1 \
  "http://127.0.0.1:$http_port/health/ready"
echo
