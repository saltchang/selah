#!/usr/bin/env bash
# Decides which jobs and steps of ci.yml run: docs/architecture/conventions/git.md#ci-的檢查
# A job runs when its inputs differ from the newest PR commit on which the job succeeded.
# Environment: EVENT, ACTION, UI_CHANGE, DRAFT, FORK, BASE_SHA, HEAD_SHA, BEFORE_SHA, GITHUB_REPOSITORY, GITHUB_OUTPUT.
set -euo pipefail

ci='^\.github/(workflows/ci\.yml|ci/|actions/)'
rust='^(backend/|openapi/|\.config/|\.cargo/|Cargo\.(toml|lock)$|rust-toolchain\.toml$|rustfmt\.toml$|clippy\.toml$)'
web='^(frontend/|openapi/|package\.json$|pnpm-(lock|workspace)\.yaml$|\.node-version$|\.oxlintrc\.json$|\.dependency-cruiser\.cjs$)'
deploy='^(deploy/|\.dockerignore$)'
lockfiles='^(Cargo\.lock|frontend/apps/app/src-tauri/Cargo\.lock|pnpm-lock\.yaml|deny\.toml|\.grype\.yaml)$'
image_layers='^(Cargo\.lock|pnpm-lock\.yaml|deploy/Dockerfile|\.grype\.yaml)$'
# The Tauri App, the web client code it shares and the API it calls.
app='^frontend/(apps/(app|web)|packages)/|^openapi/|^pnpm-lock\.yaml$'
perf='^(deploy/perf/|deploy/seed\.sql$|\.github/workflows/perf\.yml$)'
docs='\.md$'
# Read only by quick or security.
quiet="$docs|^(\.github/|\.claude/)|^(\.gitignore|\.prettier(ignore|rc\.json)|\.s10x\.toml|lefthook\.yml|commitlint\.config\.mjs|release-please-config\.json|\.release-please-manifest\.json|version\.txt|deny\.toml)\$"
# Any path that no list names also counts as an input of backend and frontend: a new tool config can change how tests run.
others="$deploy|$quiet"
# Any other path, such as rust-toolchain or .pnpmfile.cjs, counts as an input of image, so a file that the image build
# starts to read cannot skip it. The image build reads nothing in docs/.
not_image="$quiet|^docs/"

output() { echo "$1=$2" | tee -a "$GITHUB_OUTPUT"; }

if [ "$EVENT" = schedule ]; then
  for name in secrets security dependencies workflows image_scan_main; do output "$name" true; done
  for name in quick backend frontend ui image image_scan app android perf; do output "$name" false; done
  exit 0
fi

fork=$(git merge-base "$BASE_SHA" "$HEAD_SHA")

# After a force push the clone lacks the old head, but GitHub still serves it by sha.
before=
if [ -n "${BEFORE_SHA:-}" ]; then
  git cat-file -e "$BEFORE_SHA^{commit}" 2>/dev/null || git fetch --quiet --no-tags origin "$BEFORE_SHA" 2>/dev/null || true
  if git cat-file -e "$BEFORE_SHA^{commit}" 2>/dev/null; then before=$BEFORE_SHA; fi
fi

# Lines of "<job> <commit>", newest commit first, then the old head of a force push.
# Only ci.yml counts: another workflow can name a job backend-check too.
# A fork reuses no pass: a listed input can run an unlisted file, which a later commit changes unseen.
# A branch of this repo needs write access, which can change the workflows anyway.
passed=
[ "${FORK:-true}" = true ] || passed=$({ git rev-list "$fork..$HEAD_SHA"; echo "$before"; } | grep . | awk '!seen[$0]++' | while read -r sha; do
  gh api "repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs?head_sha=$sha&per_page=100" --jq '.workflow_runs[].id' |
    while read -r run; do
      gh api --paginate "repos/$GITHUB_REPOSITORY/actions/runs/$run/jobs?filter=all&per_page=100" \
        --jq '.jobs[] | select(.conclusion == "success" and (.name | contains("\n") | not)) | .name'
    done | sed "s/\$/ $sha/"
done)

# A called workflow reports its jobs as "perf-check / k6", so the commit is the last field.
last_pass() { awk -v job="$1" '$1 == job { print $NF; exit }' <<<"$passed" | grep . || echo "$fork"; }
# Without renames, a file moved out of a job's inputs still lists its old path.
changed_since() { git diff --no-renames --name-only "$1" "$HEAD_SHA"; }
# grep reads every line, so the writer never fails with SIGPIPE under pipefail.
has() { printf '%s' "$1" | grep -E "$2" >/dev/null; }
lacks_only() { printf '%s' "$1" | grep -vE "$2" >/dev/null; }

quick=$([ "$(last_pass quick-check)" = "$HEAD_SHA" ] && echo false || echo true)
output quick "$quick"
output secrets "$quick"

if [ "$DRAFT" = true ]; then
  for name in backend frontend ui image image_scan image_scan_main app android security dependencies workflows perf; do output "$name" false; done
  exit 0
fi

backend=$(changed_since "$(last_pass backend-check)")
frontend=$(changed_since "$(last_pass frontend-check)")
# A pass of ui-check may come from a run while the PR had the label ui-change, so only a PR with the label reuses it.
ui=$(changed_since "$([ "${UI_CHANGE:-false}" = true ] && last_pass ui-check || echo "$fork")")
output backend "$({ has "$backend" "$ci|$rust" || lacks_only "$backend" "$rust|$web|$lockfiles|$others"; } && echo true || echo false)"
output frontend "$({ has "$frontend" "$ci|$web" || lacks_only "$frontend" "$rust|$web|$lockfiles|$others"; } && echo true || echo false)"
output ui "$({ has "$ui" "$ci|$web" || lacks_only "$ui" "$rust|$web|$lockfiles|$others"; } && echo true || echo false)"

image_files=$(changed_since "$(last_pass image-check)")
security_files=$(changed_since "$(last_pass security-check)")
output image "$({ has "$image_files" "$ci" || lacks_only "$image_files" "$not_image"; } && echo true || echo false)"
output image_scan "$(has "$image_files" "$ci|$image_layers" && echo true || echo false)"
output app "$(has "$image_files" "$ci|$app" && echo true || echo false)"
output android "$(has "$(changed_since "$(last_pass android-check)")" "$ci|$app" && echo true || echo false)"
output security "$(lacks_only "$security_files" "$docs" && echo true || echo false)"
output dependencies "$(has "$security_files" "$ci|$lockfiles" && echo true || echo false)"
output workflows "$(has "$security_files" '^\.github/' && echo true || echo false)"
output image_scan_main false

# Only the PR's own changes count: a merge of the base branch brings in the base's changes too.
perf_files=$(grep -Fx -f <(changed_since "$fork") <<<"$(changed_since "$(last_pass perf-check)")" || true)
output perf "$(has "$perf_files" "$perf" && echo true || echo false)"
