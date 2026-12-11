#!/usr/bin/env bash
# Decides which jobs and steps of ci.yml run: docs/architecture/conventions/git.md#ci-的檢查
# A job runs when its inputs differ from the newest PR commit on which the job succeeded.
# Environment: EVENT, ACTION, DRAFT, BASE_SHA, HEAD_SHA, BEFORE_SHA, GITHUB_REPOSITORY, GITHUB_OUTPUT.
set -euo pipefail

ci='^\.github/(workflows/ci\.yml|ci/|actions/)'
rust='^(backend/|openapi/|\.config/|Cargo\.(toml|lock)$|rust-toolchain\.toml$|rustfmt\.toml$|clippy\.toml$)'
web='^(frontend/|openapi/|package\.json$|pnpm-(lock|workspace)\.yaml$|\.node-version$|\.oxlintrc\.json$|\.dependency-cruiser\.cjs$)'
image="^(deploy/|\.dockerignore$)|$rust|$web"
lockfiles='^(Cargo\.lock|pnpm-lock\.yaml|deny\.toml|\.grype\.yaml)$'
image_layers='^(Cargo\.lock|pnpm-lock\.yaml|deploy/Dockerfile|\.grype\.yaml)$'
perf='^(deploy/perf/|deploy/seed\.sql$|\.github/workflows/perf\.yml$)'
docs='^docs/|\.md$'

output() { echo "$1=$2" | tee -a "$GITHUB_OUTPUT"; }

if [ "$EVENT" = schedule ]; then
  for name in secrets security dependencies workflows image_scan_main; do output "$name" true; done
  for name in quick backend frontend image image_scan sast perf; do output "$name" false; done
  exit 0
fi

fork=$(git merge-base "$BASE_SHA" "$HEAD_SHA")

# Lines of "<job> <commit>", newest commit first. Only ci.yml counts: another workflow can name a job backend too.
passed=$(git rev-list "$fork..$HEAD_SHA" | while read -r sha; do
  gh api "repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs?head_sha=$sha&per_page=100" --jq '.workflow_runs[].id' |
    while read -r run; do
      gh api --paginate "repos/$GITHUB_REPOSITORY/actions/runs/$run/jobs?filter=all&per_page=100" \
        --jq '.jobs[] | select(.conclusion == "success") | .name'
    done | sed "s/\$/ $sha/"
done)

last_pass() { awk -v job="$1" '$1 == job { print $2; exit }' <<<"$passed" | grep . || echo "$fork"; }
# Without renames, a file moved out of a job's inputs still lists its old path.
changed_since() { git diff --no-renames --name-only "$1" "$HEAD_SHA"; }
# grep reads every line, so the writer never fails with SIGPIPE under pipefail.
has() { printf '%s' "$1" | grep -E "$2" >/dev/null; }
lacks_only() { printf '%s' "$1" | grep -vE "$2" >/dev/null; }

quick=$([ "$(last_pass quick)" = "$HEAD_SHA" ] && echo false || echo true)
output quick "$quick"
output secrets "$quick"

backend=$(changed_since "$(last_pass backend)")
frontend=$(changed_since "$(last_pass frontend)")
output backend "$(has "$backend" "$ci|$rust" && echo true || echo false)"
output frontend "$(has "$frontend" "$ci|$web" && echo true || echo false)"

if [ "$DRAFT" = true ]; then
  for name in image image_scan security sast dependencies workflows; do output "$name" false; done
else
  image_files=$(changed_since "$(last_pass image)")
  security_files=$(changed_since "$(last_pass security)")
  output image "$(has "$image_files" "$ci|$image" && echo true || echo false)"
  output image_scan "$(has "$image_files" "$ci|$image_layers" && echo true || echo false)"
  output security "$(lacks_only "$security_files" "$docs" && echo true || echo false)"
  output sast "$(lacks_only "$security_files" "$docs" && echo true || echo false)"
  output dependencies "$(has "$security_files" "$ci|$lockfiles" && echo true || echo false)"
  output workflows "$(has "$security_files" '^\.github/' && echo true || echo false)"
fi
output image_scan_main false

# k6 runs on the push that changes its inputs, not on every later push of the PR.
# After a force push the clone lacks the old head, but GitHub still serves it by sha.
[ -z "${BEFORE_SHA:-}" ] || git cat-file -e "$BEFORE_SHA^{commit}" 2>/dev/null ||
  git fetch --quiet --no-tags origin "$BEFORE_SHA" 2>/dev/null || true
if [ -n "${BEFORE_SHA:-}" ] && git cat-file -e "$BEFORE_SHA^{commit}" 2>/dev/null; then
  pushed=$(changed_since "$BEFORE_SHA")
else
  pushed=$(changed_since "$fork")
fi
# Only the PR's own changes count: a merge of the base branch brings in the base's changes too.
pushed=$(grep -Fx -f <(changed_since "$fork") <<<"$pushed" || true)
output perf "$( [ "$ACTION" != edited ] && [ "$ACTION" != ready_for_review ] && has "$pushed" "$perf" && echo true || echo false)"
