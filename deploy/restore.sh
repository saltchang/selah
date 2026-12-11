#!/usr/bin/env bash
# Restores a backup of deploy/backup.sh into the reference deployment next to this file, then checks it:
# docs/self-hosting/README.md#還原
# It stops selah, creates the database again from the dump, replaces the score files with the backup's and starts
# selah. It fails unless the readiness endpoint returns 200 and selah check-storage finds every file of the dump.
# Usage: deploy/restore.sh <backup directory> [dump file, by default the newest in the backup directory]
set -euo pipefail

backup=$(realpath "$1")
dump=$(realpath "${2:-$(find "$backup" -maxdepth 1 -name 'selah-*.dump' | sort | tail --lines=1)}")
cd "$(dirname "$0")"

docker compose stop selah
docker compose up --detach --wait postgres
docker compose exec -T postgres dropdb --username postgres --force --if-exists selah
docker compose exec -T postgres pg_restore --username postgres --dbname postgres --create --exit-on-error <"$dump"

# The selah image has no shell, so a container of the postgres image writes into selah's volume.
docker compose create --no-recreate selah
docker run --rm --volumes-from "$(docker compose ps --all --quiet selah)" --volume "$backup/score-files:/backup:ro" \
  "$(docker compose config --images postgres)" \
  sh -c 'find /var/lib/selah/score-files -mindepth 1 -delete && cp --archive /backup/. /var/lib/selah/score-files/'

docker compose up --detach --wait
curl --silent --show-error --fail --retry 30 --retry-all-errors --retry-delay 1 \
  --output /dev/null --write-out 'readiness: %{http_code}\n' http://127.0.0.1:8080/health/ready
docker compose run --rm --no-deps -T selah check-storage
echo "restored $dump"
