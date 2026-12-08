#!/usr/bin/env bash
# Runs step 5 of run.sh with TypeScript 7 in place of 5.9. See README.md, "TypeScript 7".
set -euo pipefail
cd "$(dirname "$0")"
TOOLS="$PWD/.run/ts59"
mkdir -p "$TOOLS"
cd web
# openapi-typescript declares a peer dependency on typescript@^5.x, so npm refuses TypeScript 7 beside it without this flag.
npm ci --silent --legacy-peer-deps
echo "tsc: $(npx tsc -v)"

echo "## 1. openapi-typescript with TypeScript 7"
if npm run -s generate >"$TOOLS/generate.txt" 2>&1; then echo "openapi-typescript ran with TypeScript 7" >&2; exit 1; fi
grep -m1 -E 'TypeError.*|→' "$TOOLS/generate.txt"

echo "## 2. tsc 7 on types that openapi-typescript generates with TypeScript 5.9 in a separate directory"
npm install --silent --no-save --prefix "$TOOLS" typescript@5.9.3 openapi-typescript@7.13.0
generate() { "$TOOLS/node_modules/.bin/openapi-typescript" ../openapi/openapi.yaml -o src/schema.d.ts >/dev/null; }
generate
npm run -s typecheck
echo "ok: typecheck passes"
cp ../openapi/openapi.yaml "$TOOLS/openapi.yaml.orig"
sed -i 's/required: \[id, title\]/required: [id, name]/; s/        title: { type: string }$/        name: { type: string }/' ../openapi/openapi.yaml
generate
if npm run -s typecheck >"$TOOLS/tsc.txt" 2>&1; then echo "typecheck passed on the renamed field" >&2; exit 1; fi
grep -m1 -oE "Property 'title' does not exist[^.]*" "$TOOLS/tsc.txt"
cp "$TOOLS/openapi.yaml.orig" ../openapi/openapi.yaml
generate
