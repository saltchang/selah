#!/bin/sh
# Checks the idle memory of the API server, the compressed image size and the database size against docs/architecture/README.md#資源用量.
set -eu

compose="docker compose --file deploy/compose.yaml --file deploy/perf/compose.yaml"
failed=0

check() {
  printf '%s: %s bytes (at most %s)\n' "$1" "$2" "$3"
  case "$2" in
    "" | 0 | *[!0-9]*)
      echo "::error::$1 could not be measured"
      failed=1
      return
      ;;
  esac
  if [ "$2" -gt "$3" ]; then
    echo "::error::$1 is over its target"
    failed=1
  fi
}

usage=$(docker stats --no-stream --format '{{.MemUsage}}' "$($compose ps --quiet selah)")
check "API server memory (idle)" "$(echo "${usage%%B *}" | numfmt --from=iec-i)" $((64 * 1024 * 1024))
check "container image (gzip)" "$(docker save "${SELAH_IMAGE:-selah:dev}" | gzip | wc -c)" 60000000
check "database" "$($compose exec -T postgres psql --username selah --tuples-only --no-align --command "SELECT pg_database_size('selah')")" 2000000000

exit "$failed"
