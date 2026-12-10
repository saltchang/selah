#!/usr/bin/env bash
# Usage: start.sh <state dir> [http port] [metrics port] [postgres port]
set -euo pipefail

state=$(realpath -m "${1:?state dir}")
http_port=${2:-18080}
metrics_port=${3:-19090}
pg_port=${4:-15432}
: "${PG_BIN:?set PG_BIN to the directory holding initdb and pg_ctl}"

mkdir -p "$state"
"$PG_BIN/initdb" --pgdata "$state/pg" --username selah --auth trust --locale C.UTF-8 --encoding UTF8 >"$state/initdb.log"
printf "port = %s\nunix_socket_directories = '%s'\nlisten_addresses = '127.0.0.1'\n" \
  "$pg_port" "$state" >>"$state/pg/postgresql.conf"
"$PG_BIN/pg_ctl" --pgdata "$state/pg" --log "$state/postgres.log" --wait start >/dev/null
"$PG_BIN/createdb" --host 127.0.0.1 --port "$pg_port" --username selah selah

SELAH_DATABASE__URL="postgres://selah@127.0.0.1:$pg_port/selah" \
  SELAH_HTTP__ADDR="127.0.0.1:$http_port" \
  SELAH_METRICS__ADDR="127.0.0.1:$metrics_port" \
  SELAH_WEB__DIR=frontend/apps/web/dist \
  target/release/selah serve >"$state/selah.jsonl" 2>&1 &
echo $! >"$state/selah.pid"

curl --silent --show-error --fail --retry 30 --retry-all-errors --retry-delay 1 \
  "http://127.0.0.1:$http_port/health/ready"
echo
