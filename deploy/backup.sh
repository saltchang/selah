#!/usr/bin/env bash
# Backs up the running reference deployment into a directory: docs/self-hosting/README.md#備份
# The database dump comes first, then the score files: the server deletes an unused file only later, so every file
# that the dump names is in the backup. Files never change, so only the files that the backup lacks are copied.
# The newest 14 dumps stay.
# Usage: deploy/backup.sh <backup directory>
set -euo pipefail

backup=$(realpath --canonicalize-missing "$1")
mkdir -p "$backup/score-files"
cd "$(dirname "$0")"

dump="$backup/selah-$(date --utc +%Y%m%dT%H%M%SZ).dump"
docker compose exec -T postgres pg_dump --username postgres --format custom selah >"$dump.partial"
mv "$dump.partial" "$dump"

# The selah image has no shell, so a container of the postgres image copies the files out of selah's volume.
docker run --rm --volumes-from "$(docker compose ps --all --quiet selah)" --volume "$backup/score-files:/backup" \
  "$(docker compose config --images postgres)" cp --archive --update=none /var/lib/selah/score-files/. /backup/

find "$backup" -maxdepth 1 -name 'selah-*.dump' | sort | head --lines=-14 | xargs --no-run-if-empty rm --
echo "backed up to $dump"
