#!/usr/bin/env bash
# Tests release-notes.sh on a scratch repo with tagged releases.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/release-notes.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
cd "$work" && git init --quiet repo && cd repo
dir=backend/crates/infrastructure/migrations
mkdir -p "$dir"

# release <tag> [<migration file> <sql>]...: commits the migrations and tags the commit.
release() {
  local tag=$1
  shift
  while [ "$#" -gt 0 ]; do echo "$2" >"$dir/$1" && git add "$dir/$1" && shift 2; done
  git commit --quiet --allow-empty -m "$tag" && git tag "$tag"
}
failures=0
expect() {
  local notes
  notes=$("$script" "$1")
  if ! grep --quiet --fixed-strings -- "$2" <<<"$notes"; then
    printf 'FAIL %s: no line with %s\n%s\n' "$1" "$2" "$notes"
    failures=$((failures + 1))
  fi
}

release v0.2.0 0001_a.sql 'CREATE TABLE a (id int);' 0002_b.sql 'CREATE TABLE b (id int);'
release v0.3.0 0003_c.sql 'ALTER TABLE a ALTER COLUMN id DROP DEFAULT;'
release v0.4.0 0004_d.sql 'ALTER TABLE a DROP COLUMN id;'
release v0.5.0
release v1.0.0 0005_e.sql 'CREATE TABLE e (id int);'
release v1.1.0 0006_f.sql 'DROP TABLE b;'

expect v0.2.0 '本發行版新增的 migration：`0001_a.sql`、`0002_b.sql`。'
expect v0.2.0 '本發行版是第一個發行版。'
expect v0.3.0 '能直接升到本發行版的最舊發行版：v0.2.0。'
expect v0.4.0 '以 image 回退時能回到的最舊發行版：v0.3.0。'
expect v0.5.0 '本發行版沒有新增 migration。'
expect v0.5.0 '能直接升到本發行版的最舊發行版：v0.3.0。'
expect v1.0.0 '能直接升到本發行版的最舊發行版：v0.5.0。'
expect v1.1.0 '能直接升到本發行版的最舊發行版：v1.0.0。'
expect v1.1.0 '支援的 PostgreSQL 主要版本：18 與 19。'

[ "$failures" -eq 0 ] && echo "release-notes.sh: every test passed"
exit "$((failures > 0))"
