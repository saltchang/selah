#!/usr/bin/env bash
# Checks the contract-first API stack. See README.md.
set -euo pipefail

PG_BIN=${PG_BIN:?Set PG_BIN to the bin directory of PostgreSQL 18}
PORT=${PORT:-55433}
cd "$(dirname "$0")"
WORK="$PWD/.run"
rm -rf "$WORK"
mkdir -p "$WORK"

"$PG_BIN/initdb" -D "$WORK/data" -U postgres -A trust --encoding=UTF8 --locale=C \
  --locale-provider=builtin --builtin-locale=C.UTF-8 >/dev/null
"$PG_BIN/pg_ctl" -D "$WORK/data" -l "$WORK/postgres.log" -w \
  -o "-p $PORT -k '' -c listen_addresses=127.0.0.1" start >/dev/null
trap '"$PG_BIN/pg_ctl" -D "$WORK/data" -m fast stop >/dev/null' EXIT
psql() { "$PG_BIN/psql" -h 127.0.0.1 -p "$PORT" -U postgres -X -q -v ON_ERROR_STOP=1 "$@"; }

# The sqlx macros check each query against this database at compile time.
psql -d postgres -c "create database selah_schema" -c "create database selah_test"
for f in migrations/*.sql; do psql -d selah_schema -f "$f"; done
export DATABASE_URL="postgres://postgres@127.0.0.1:$PORT/selah_schema"
export TEST_DATABASE_URL="postgres://postgres@127.0.0.1:$PORT/selah_test"
export CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS:-2}

echo "## 1. The domain and application crates depend on no framework or database crate"
for crate in domain application; do
  if cargo tree -q -p "$crate" -e normal | grep -E ' (sqlx|axum|tokio|serde) v'; then
    echo "FAIL: $crate depends on a framework or database crate"; exit 1
  fi
  echo "ok: $crate"
done

echo
echo "## 2. Unit tests, and the contract test against openapi/openapi.yaml"
cargo test -q --workspace 2>&1 | tee "$WORK/test.txt" | grep -E '^test result: .*[1-9][0-9]* passed'

echo
echo "## 3. A response that breaks the spec fails the contract test"
sed -i.bak '/^struct SongResponse/,/^}/ s/^    title: String,$/    #[serde(rename = "name")]\n    title: String,/' crates/api/src/lib.rs
if cargo test -q -p api --test contract >"$WORK/contract.txt" 2>&1; then
  mv crates/api/src/lib.rs.bak crates/api/src/lib.rs && touch crates/api/src/lib.rs
  echo "FAIL: the contract test passed"; exit 1
fi
mv crates/api/src/lib.rs.bak crates/api/src/lib.rs && touch crates/api/src/lib.rs
grep -m1 -oE 'returned undocumented[^"]*|breaks the schema' "$WORK/contract.txt"

echo
echo "## 4. A query that does not match the schema does not compile"
sed -i.bak 's/select id, title from song where id/select id, name from song where id/' crates/infrastructure/src/lib.rs
if cargo build -q -p infrastructure 2>"$WORK/broken.txt"; then
  mv crates/infrastructure/src/lib.rs.bak crates/infrastructure/src/lib.rs && touch crates/infrastructure/src/lib.rs
  echo "FAIL: the broken query compiled"; exit 1
fi
mv crates/infrastructure/src/lib.rs.bak crates/infrastructure/src/lib.rs && touch crates/infrastructure/src/lib.rs
grep -m1 -oE 'column "name" does not exist' "$WORK/broken.txt"

echo
echo "## 5. The frontend types come from the spec, and a breaking spec change fails the type check"
(cd web && npm ci --silent && npm run -s generate && npm run -s typecheck && echo "ok: typecheck passes")
cp openapi/openapi.yaml "$WORK/openapi.yaml.orig"
sed -i 's/required: \[id, title\]/required: [id, name]/; s/        title: { type: string }$/        name: { type: string }/' openapi/openapi.yaml
(cd web && npm run -s generate >/dev/null && ! npm run -s typecheck >"$WORK/tsc.txt" 2>&1) && grep -m1 -oE "Property 'title' does not exist[^.]*" "$WORK/tsc.txt"
cp "$WORK/openapi.yaml.orig" openapi/openapi.yaml
(cd web && npm run -s generate >/dev/null)

echo
echo "## 6. Argon2id cost on this machine"
cargo run -q --release -p infrastructure --example argon2_cost
