#!/usr/bin/env bash
# Prints the upgrade section that the release job adds to the release notes of <tag>: docs/architecture/operations.md#發版
# A release whose new migrations drop a table or a column limits upgrades and rollbacks
# (docs/architecture/operations.md#升級路徑). The oldest release that upgrades directly to <tag>, and the oldest that
# <tag> rolls back to by image, is the release before the newest such release, and not older than the last release
# of the previous major version. A migration that drops a column writes DROP COLUMN, so this script finds it.
# Usage: deploy/release-notes.sh <tag>
set -euo pipefail

tag=$1
migrations=backend/crates/infrastructure/migrations
mapfile -t tags < <(git tag --list 'v*' --sort=version:refname | sed "/^${tag//./\\.}\$/q")
current=$((${#tags[@]} - 1))
[ "${tags[current]}" = "$tag" ] || { echo "no tag $tag" >&2; exit 1; }

added() {
  if [ "$1" -eq 0 ]; then git ls-tree --name-only "${tags[0]}" "$migrations/"; else
    git diff --name-only --diff-filter=A "${tags[$1 - 1]}" "${tags[$1]}" -- "$migrations"; fi
}
drops() {
  local files
  mapfile -t files < <(added "$1")
  [ "${#files[@]}" -gt 0 ] && git grep --quiet --ignore-case --extended-regexp 'DROP[[:space:]]+(TABLE|COLUMN)' "${tags[$1]}" -- "${files[@]}"
}

major=${tag#v} && major=${major%%.*}
oldest=$current
for i in "${!tags[@]}"; do
  version=${tags[i]#v}
  if [ "${version%%.*}" = "$major" ]; then oldest=$((i > 0 ? i - 1 : 0)) && break; fi
done
for ((i = oldest + 1; i <= current; i++)); do
  if drops "$i"; then oldest=$((i - 1)); fi
done

mapfile -t new < <(added "$current" | xargs --no-run-if-empty -n 1 basename)
echo "## 升級"
echo
if [ "${#new[@]}" -eq 0 ]; then
  echo "- 本發行版沒有新增 migration。"
else
  list=$(printf '`%s`、' "${new[@]}")
  echo "- 本發行版新增的 migration：${list%、}。"
fi
# The PostgreSQL versions that CI tests: docs/architecture/decisions.md#資料庫
echo "- 支援的 PostgreSQL 主要版本：18 與 19。"
if [ "$oldest" -eq "$current" ]; then
  echo "- 本發行版是第一個發行版。"
else
  echo "- 能直接升到本發行版的最舊發行版：${tags[oldest]}。更舊的發行版先升到 ${tags[oldest]}。"
  echo "- 以 image 回退時能回到的最舊發行版：${tags[oldest]}。回到更舊的發行版時，以升級前的備份還原。"
fi
