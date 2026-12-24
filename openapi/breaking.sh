#!/usr/bin/env bash
# Fails when openapi/bundled.json makes a breaking change to the contract of the last release, as
# docs/architecture/architecture.md#版本策略 defines it. Before the first release, it compares with the base branch.
# Usage: openapi/breaking.sh [base branch, default origin/main]
set -euo pipefail

# shortcut: a release is a tag that starts with v; follow the tag format of the release workflow once #8 adds it.
base=$(git describe --tags --abbrev=0 --match 'v*' 2>/dev/null || git merge-base HEAD "${1:-origin/main}")
if ! git cat-file -e "$base:openapi/bundled.json" 2>/dev/null; then
  echo "$base has no openapi/bundled.json; there is no contract to compare with."
  exit 0
fi

dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
git show "$base:openapi/bundled.json" >"$dir/base.json"
echo "Comparing openapi/bundled.json with $(git describe --always --tags "$base")"
# openapi/breaking-ignore.txt lists the breaking changes an issue asked for before the first release, and the new enum
# values in responses, which oasdiff reports but docs/architecture/architecture.md#版本策略 allows.
oasdiff breaking "$dir/base.json" openapi/bundled.json --fail-on ERR --err-ignore openapi/breaking-ignore.txt
