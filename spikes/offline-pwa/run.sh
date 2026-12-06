#!/usr/bin/env bash
# Builds the PWA and checks it offline in headless Chromium. See README.md.
set -euo pipefail
cd "$(dirname "$0")"
npm ci --silent
npx playwright install chromium
npm run -s scores
npm run -s build
npx playwright test --reporter=list
