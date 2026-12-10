#!/usr/bin/env bash
# Checks a selah deployment without changing it: readiness passes and, when SMOKE_METRICS_URL is set,
# selah_build_info shows the expected commit.
#   SMOKE_URL          the HTTP URL of the deployment
#   SMOKE_METRICS_URL  the URL of its metrics port; optional
#   SMOKE_COMMIT       the expected commit; defaults to the head of main on origin
set -euo pipefail

: "${SMOKE_URL:?set SMOKE_URL to the HTTP URL of the deployment}"
SMOKE_URL=${SMOKE_URL%/}

if ! curl --silent --show-error --fail --max-time 10 --output /dev/null "$SMOKE_URL/health/ready"; then
  echo "readiness failed: $SMOKE_URL/health/ready" >&2
  exit 1
fi

if [ -z "${SMOKE_METRICS_URL:-}" ]; then
  echo "ready"
  exit 0
fi

expected=${SMOKE_COMMIT:-$(git ls-remote origin refs/heads/main | cut -f1)}
if ! metrics=$(curl --silent --show-error --fail --max-time 10 "$SMOKE_METRICS_URL/metrics"); then
  echo "metrics failed: $SMOKE_METRICS_URL/metrics" >&2
  exit 1
fi

running=$(sed -n 's/^selah_build_info{.*commit="\([^"]*\)".*/\1/p' <<<"$metrics")
if [ "$running" != "$expected" ]; then
  echo "version mismatch: running ${running:-none}, expected $expected" >&2
  exit 1
fi

echo "ready, running $running"
