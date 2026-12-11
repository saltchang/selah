#!/usr/bin/env bash
# Backs up the running reference deployment into a directory: docs/self-hosting/README.md#備份
# The database dump comes first, then the score files: the server deletes an unused file only later, so every file
# that the dump names is in the backup. Files never change, so only the files that the backup lacks are copied.
# The newest 14 dumps stay, each with the list of files that the volume held. A file that no kept list names is
# deleted from the backup, so a file that the church deleted stays in the backup for at most 14 backups.
# Usage: deploy/backup.sh <backup directory>
set -euo pipefail
# The dump holds the members' email addresses and password hashes.
umask 077

backup=$(realpath --canonicalize-missing "$1")
mkdir -p "$backup/score-files"
cd "$(dirname "$0")"

stamp=$(date --utc +%Y%m%dT%H%M%SZ)
docker compose exec -T postgres pg_dump --username postgres --format custom selah >"$backup/selah-$stamp.dump.partial"
mv "$backup/selah-$stamp.dump.partial" "$backup/selah-$stamp.dump"

# The selah image has no shell, so a container of the postgres image copies the files out of selah's volume.
docker run --rm --volumes-from "$(docker compose ps --all --quiet selah)" --volume "$backup:/backup" \
  --env STAMP="$stamp" "$(docker compose config --images postgres)" sh -euc '
    cd /var/lib/selah/score-files
    find . -type f | sort >"/backup/selah-$STAMP.files"
    cp --archive --update=none . /backup/score-files/
    for old in $(find /backup -maxdepth 1 -name "selah-*.dump" | sort | head --lines=-14); do
      rm --force -- "$old" "${old%.dump}.files"
    done
    sort --unique /backup/selah-*.files >/tmp/kept
    cd /backup/score-files
    find . -type f | sort | comm -23 - /tmp/kept | xargs --no-run-if-empty rm --
  '
echo "backed up to $backup/selah-$stamp.dump"
