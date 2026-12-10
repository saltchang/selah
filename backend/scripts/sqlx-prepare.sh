#!/usr/bin/env bash
# Writes the query data that `sqlx::query!` reads when SQLX_OFFLINE=true, from an empty database with the migrations applied.
# With --check it writes nothing and fails when the committed query data differs.
# Usage: DATABASE_URL=postgres://<user>@<host>/<empty database> backend/scripts/sqlx-prepare.sh [--check]
set -euo pipefail

: "${DATABASE_URL:?set DATABASE_URL to an empty PostgreSQL database}"
crate=backend/crates/infrastructure
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT

for migration in "$crate"/migrations/*.sql; do
  psql "$DATABASE_URL" --quiet --set ON_ERROR_STOP=1 --file "$migration"
done
# The macros run again only when the crate compiles again.
cargo clean --quiet --package infrastructure
SQLX_OFFLINE=false SQLX_OFFLINE_DIR="$out" cargo check --quiet --locked --package infrastructure --all-targets

if [ "${1:-}" = --check ]; then
  diff --recursive --brief "$crate/.sqlx" "$out" || {
    echo "The query data in $crate/.sqlx does not match the queries and migrations. Run backend/scripts/sqlx-prepare.sh." >&2
    exit 1
  }
else
  rm -rf "$crate/.sqlx"
  cp -r "$out" "$crate/.sqlx"
fi
