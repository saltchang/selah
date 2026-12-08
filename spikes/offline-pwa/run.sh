#!/usr/bin/env bash
# Builds the PWA and checks it offline in headless Chromium and WebKit. See README.md.
set -euo pipefail
cd "$(dirname "$0")"
npm ci --silent
if [ -x .run/minibrowser.sh ]; then
  # Written by webkit-without-root.sh.
  export WEBKIT_EXECUTABLE="$PWD/.run/minibrowser.sh" PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1
fi
npx playwright install chromium-headless-shell webkit
npm run -s scores
npm run -s build
npx playwright test --reporter=list
