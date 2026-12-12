#!/usr/bin/env bash
# Waits for the Deploy run that the dev environment's report starts for a commit of main, and exits with its result.
# s10x ship runs it as the smoke command, so the wait runs on the caller's machine, not on a runner.
# Usage: deploy/dev-deploy-result.sh [commit], by default the newest commit of main on origin.
set -euo pipefail

sha=${1:-$(git ls-remote origin refs/heads/main | cut -f1)}
# The image build takes up to 15 minutes and the dev environment reports within 10 minutes after it.
deadline=$(($(date +%s) + ${DEPLOY_WAIT_SECONDS:-1500}))

finished() {
  gh run list --workflow deploy.yml --event deployment_status --commit "$sha" --json conclusion,status,url,displayTitle \
    --jq '[.[] | select(.displayTitle == "Deploy to dev" and .status == "completed" and .conclusion != "skipped")][0] // empty | "\(.conclusion) \(.url)"'
}

until run=$(finished) && [ -n "$run" ]; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "no Deploy run finished for $sha"
    exit 1
  fi
  sleep 30
done
echo "Deploy of $sha: $run"
[ "${run%% *}" = success ]
