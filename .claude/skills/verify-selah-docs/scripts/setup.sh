#!/usr/bin/env bash
# Installs the render tools into $VERIFY_TOOLS (default: ~/.cache/verify-selah-docs, outside the repo).
set -euo pipefail
tools=${VERIFY_TOOLS:-${XDG_CACHE_HOME:-$HOME/.cache}/verify-selah-docs}
mkdir -p "$tools"
if ! cmp -s "$(dirname "$0")/tools/package-lock.json" "$tools/package-lock.json"; then
  cp "$(dirname "$0")"/tools/package.json "$(dirname "$0")"/tools/package-lock.json "$tools"/
  npm ci --prefix "$tools" --no-audit --no-fund >/dev/null
fi
"$tools/node_modules/.bin/playwright" install chromium-headless-shell >/dev/null 2>&1 || "$tools/node_modules/.bin/playwright" install chromium >/dev/null
echo "$tools"
