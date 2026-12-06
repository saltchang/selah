#!/usr/bin/env bash
# Installs the render tools into $VERIFY_TOOLS (default: ~/.cache/verify-selah-docs, outside the repo).
set -euo pipefail
tools=${VERIFY_TOOLS:-${XDG_CACHE_HOME:-$HOME/.cache}/verify-selah-docs}
mkdir -p "$tools"
if [ ! -d "$tools/node_modules/mermaid" ]; then
  npm install --prefix "$tools" --no-audit --no-fund playwright@1.49.1 mermaid@11.17.2 github-markdown-css@5.9.0 >/dev/null
fi
"$tools/node_modules/.bin/playwright" install chromium-headless-shell >/dev/null 2>&1 || "$tools/node_modules/.bin/playwright" install chromium >/dev/null
echo "$tools"
