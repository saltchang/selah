#!/usr/bin/env bash
# Checks that a release can become stable: a beta deployment of it reported success with the digest of its image, and
# it is not older than the stable version, the newest release that is neither a draft nor a pre-release. The promote
# workflow runs it before it moves any tag. Needs gh logged in to GitHub.
# Usage: deploy/promote-check.sh <version, such as 0.4.0> <digest of the version's image>
set -euo pipefail

version=$1
digest=$2
repo=${GITHUB_REPOSITORY:-saltchang/selah}
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "$version is not a version X.Y.Z"; exit 1; }
[[ $digest =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "$digest is not a digest"; exit 1; }

# A newer beta deployment marks the earlier ones inactive, so any success status counts, not only the latest one.
deployed=false
for id in $(gh api --paginate "repos/$repo/deployments?environment=beta&ref=v$version" --jq '.[].id'); do
  if [ -n "$(gh api --paginate "repos/$repo/deployments/$id/statuses" \
    --jq ".[] | select(.state == \"success\" and .description == \"$digest\") | .state")" ]; then
    deployed=true
  fi
done
[ "$deployed" = true ] || { echo "no successful beta deployment of $version runs $digest"; exit 1; }

stable=$(gh api --paginate "repos/$repo/releases?per_page=100" \
  --jq '.[] | select((.draft or .prerelease) | not) | .tag_name | ltrimstr("v")' | sort --version-sort | tail -n 1)
if [ -n "$stable" ] && [ "$(printf '%s\n' "$stable" "$version" | sort --version-sort | tail -n 1)" != "$version" ]; then
  echo "$version is older than the stable version $stable"
  exit 1
fi
echo "$version can become stable: a beta deployment of it runs $digest, and the stable version is ${stable:-none}"
