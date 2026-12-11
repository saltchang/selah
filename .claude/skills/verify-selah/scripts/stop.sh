#!/usr/bin/env bash
# Usage: stop.sh <state dir> [evidence dir]
set -uo pipefail

state=$(realpath -m "${1:?state dir}")
: "${PG_BIN:?set PG_BIN to the directory holding initdb and pg_ctl}"

if [[ -f $state/selah.pid ]]; then
  pid=$(cat "$state/selah.pid")
  kill -TERM "$pid" 2>/dev/null && tail --pid="$pid" -f /dev/null
fi
[[ -f $state/oidc-mock.pid ]] && kill -TERM "$(cat "$state/oidc-mock.pid")" 2>/dev/null
[[ -f $state/mailpit.pid ]] && kill -TERM "$(cat "$state/mailpit.pid")" 2>/dev/null
[[ -n ${2:-} && -f $state/selah.jsonl ]] && cp "$state/selah.jsonl" "$2/"
[[ -d $state/pg ]] && "$PG_BIN/pg_ctl" --pgdata "$state/pg" --mode fast stop >/dev/null
rm -rf "$state"
