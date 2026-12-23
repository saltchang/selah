#!/usr/bin/env bash
# Tests changes.sh on a scratch repo. A stub gh lists the jobs that succeeded on each commit:
# checks/<sha> in ci.yml, checks/<sha>.other in another workflow.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/changes.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin" "$work/checks"
cat >"$work/bin/gh" <<'EOF'
#!/usr/bin/env bash
url=$(printf '%s\n' "$@" | grep '^repos/')
case "$url" in
  */actions/workflows/ci.yml/runs\?head_sha=*) sha=${url#*head_sha=} && sha=${sha%%&*} && [ -e "$CHECKS/$sha" ] && echo "$sha" ;;
  */actions/runs/*/jobs*) run=${url#*/actions/runs/} && cat "$CHECKS/${run%%/*}" 2>/dev/null ;;
  */commits/*/check-runs*) sha=${url#*/commits/} && cat "$CHECKS/${sha%%/*}"* 2>/dev/null ;;
esac
exit 0
EOF
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH" CHECKS="$work/checks" GITHUB_REPOSITORY=owner/repo
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com

cd "$work" && git init --quiet --initial-branch main repo && cd repo
commit() { mkdir -p "$(dirname "$1")" && echo "$RANDOM" >>"$1" && git add "$1" && git commit --quiet -m "$1" && git rev-parse HEAD; }
passed() { printf '%s\n' "${@:2}" >"$CHECKS/$1"; }
passed_elsewhere() { printf '%s\n' "${@:2}" >"$CHECKS/$1.other"; }

base=$(commit README.md)
failures=0
# check <expected outputs> -- <environment>: runs changes.sh and compares the named outputs.
check() {
  local expected=$1 name actual
  shift
  : >"$work/output"
  env EVENT=pull_request ACTION=synchronize UI_CHANGE=true DRAFT=false FORK=false BASE_SHA="$base" BEFORE_SHA= GITHUB_OUTPUT="$work/output" "$@" \
    "$script" >/dev/null
  for pair in $expected; do
    name=${pair%=*}
    actual=$(sed -n "s/^$name=//p" "$work/output")
    if [ "$actual" != "${pair#*=}" ]; then
      echo "FAIL ${FUNCNAME[1]}: $name is $actual, expected ${pair#*=}"
      failures=$((failures + 1))
    fi
  done
}

all_jobs=(quick-check backend-check frontend-check ui-check image-check security-check)

docs_only_push_runs_only_quick() {
  local first second
  first=$(commit backend/src/lib.rs)
  passed "$first" "${all_jobs[@]}"
  second=$(commit docs/guide.md)
  check "quick=true secrets=true backend=false frontend=false ui=false image=false security=false perf=false" \
    HEAD_SHA="$second" BEFORE_SHA="$first"
}

frontend_push_skips_backend_after_backend_passed() {
  local first second
  first=$(commit backend/src/main.rs)
  passed "$first" quick-check backend-check
  second=$(commit frontend/src/app.ts)
  check "backend=false frontend=true ui=true" HEAD_SHA="$second"
}

draft_runs_only_quick() {
  local head
  head=$(commit .github/ci/changes.sh)
  check "quick=true secrets=true backend=false frontend=false ui=false image=false image_scan=false app=false android=false security=false dependencies=false workflows=false perf=false" \
    HEAD_SHA="$head" DRAFT=true
}

ready_runs_the_jobs_that_the_draft_skipped() {
  local head
  head=$(commit .github/ci/changes.sh)
  passed "$head" quick-check
  check "quick=false backend=true frontend=true ui=true image=true app=true android=true security=true" \
    HEAD_SHA="$head" ACTION=ready_for_review
}

ui_reruns_only_when_its_own_pass_is_older() {
  local first second
  first=$(commit frontend/packages/ui/src/Button.tsx)
  passed "$first" quick-check frontend-check
  second=$(commit backend/src/after_ui.rs)
  check "frontend=false ui=true" HEAD_SHA="$second" BEFORE_SHA="$first"
}

removing_ui_change_reruns_ui_after_its_pass() {
  local head
  head=$(commit frontend/packages/ui/src/Label.tsx)
  passed "$head" "${all_jobs[@]}"
  check "quick=false frontend=false ui=true" HEAD_SHA="$head" ACTION=unlabeled UI_CHANGE=false
}

another_label_keeps_the_pass_of_ui() {
  local head
  head=$(commit frontend/packages/ui/src/OtherLabel.tsx)
  passed "$head" "${all_jobs[@]}"
  check "ui=false" HEAD_SHA="$head" ACTION=labeled
}

a_pr_without_ui_change_reruns_ui_after_a_docs_commit() {
  local story docs
  story=$(commit frontend/packages/ui/src/Unlabeled.tsx)
  passed "$story" "${all_jobs[@]}"
  docs=$(commit docs/after_unlabel.md)
  check "frontend=false ui=true" HEAD_SHA="$docs" BEFORE_SHA="$story" UI_CHANGE=false
}

a_pr_without_ui_change_skips_ui_without_frontend_changes() {
  local head
  head=$(commit backend/src/label.rs)
  check "ui=false" HEAD_SHA="$head" UI_CHANGE=false
}

ready_runs_image_and_sast_without_scans() {
  local head
  head=$(commit backend/src/ready.rs)
  passed "$head" quick-check backend-check frontend-check
  check "quick=false backend=false image=true image_scan=false security=true dependencies=false workflows=false" \
    HEAD_SHA="$head" ACTION=ready_for_review
}

app_change_runs_the_tauri_app_checks() {
  local head
  head=$(commit frontend/apps/app/src-tauri/src/lib.rs)
  check "app=true android=true image=true image_scan=false" HEAD_SHA="$head"
}

backend_change_skips_the_tauri_app_checks() {
  local head
  head=$(commit backend/src/no_app.rs)
  check "app=false android=false image=true" HEAD_SHA="$head"
}

android_runs_again_after_a_run_that_passed_only_image() {
  local first second
  first=$(commit frontend/packages/core/src/shared.ts)
  passed "$first" "${all_jobs[@]}"
  second=$(commit docs/after_app.md)
  check "app=false android=true" HEAD_SHA="$second" BEFORE_SHA="$first"
}

lockfile_runs_dependency_and_image_scans() {
  local head
  head=$(commit Cargo.lock)
  check "dependencies=true image_scan=true workflows=false" HEAD_SHA="$head"
}

workflow_change_runs_the_workflow_audit() {
  local head
  head=$(commit .github/workflows/perf.yml)
  check "workflows=true dependencies=false backend=false perf=true" HEAD_SHA="$head"
}

failed_backend_runs_again_after_docs_push() {
  local first second
  first=$(commit backend/src/broken.rs)
  passed "$first" quick-check frontend-check image-check security-check
  second=$(commit docs/notes.md)
  check "backend=true frontend=false" HEAD_SHA="$second" BEFORE_SHA="$first"
}

readme_push_on_ready_pr_skips_every_job() {
  local first second
  first=$(commit frontend/src/ready.ts)
  passed "$first" "${all_jobs[@]}"
  second=$(commit README.md)
  check "backend=false frontend=false image=false security=false" HEAD_SHA="$second" BEFORE_SHA="$first"
}

title_edit_runs_only_the_commit_check() {
  local head
  head=$(commit backend/src/title.rs)
  passed "$head" "${all_jobs[@]}"
  check "quick=false secrets=false backend=false frontend=false image=false security=false perf=false" \
    HEAD_SHA="$head" ACTION=edited
}

perf_runs_only_on_the_push_that_changes_its_inputs() {
  local first second
  first=$(commit deploy/perf/load.js)
  check "perf=true image=true" HEAD_SHA="$first" ACTION=opened
  passed "$first" "perf-check / k6"
  second=$(commit backend/src/after_perf.rs)
  check "perf=false" HEAD_SHA="$second" BEFORE_SHA="$first"
}

perf_skips_a_force_push_that_changes_no_perf_input() {
  local first old new
  first=$(commit deploy/perf/load.js)
  git clone --quiet --no-checkout "$PWD" "$work/remote" && git -C "$work/remote" checkout --quiet --detach "$first"
  old=$(cd "$work/remote" && commit backend/src/reworded.rs)
  passed "$old" "perf-check / k6"
  git remote add origin "$work/remote"
  new=$(commit backend/src/reworded.rs)
  check "perf=false" HEAD_SHA="$new" BEFORE_SHA="$old"
  git remote remove origin && rm -rf "$work/remote"
}

perf_runs_again_after_a_run_that_did_not_finish_k6() {
  local first
  first=$(commit deploy/perf/cancelled.js)
  check "perf=true" HEAD_SHA="$first" ACTION=ready_for_review BEFORE_SHA="$first"
}

perf_skips_the_perf_change_that_a_base_merge_brings() {
  local first new_base merge
  first=$(commit backend/src/before_merge.rs)
  git checkout --quiet --detach "$base"
  new_base=$(commit deploy/perf/load.js)
  git checkout --quiet --detach "$first"
  git merge --quiet --no-edit "$new_base"
  merge=$(git rev-parse HEAD)
  check "perf=false" HEAD_SHA="$merge" BASE_SHA="$new_base" BEFORE_SHA="$first"
}

openapi_change_runs_backend() {
  local first second
  first=$(commit backend/src/contract.rs)
  passed "$first" "${all_jobs[@]}"
  second=$(commit openapi/bundled.json)
  check "backend=true frontend=true" HEAD_SHA="$second" BEFORE_SHA="$first"
}

cargo_config_change_runs_backend() {
  local first second
  first=$(commit .cargo/config.toml)
  passed "$first" "${all_jobs[@]}"
  git rm --quiet .cargo/config.toml && git commit --quiet -m remove
  second=$(git rev-parse HEAD)
  check "backend=true" HEAD_SHA="$second" BEFORE_SHA="$first"
}

unlisted_file_runs_backend_and_frontend() {
  local first second
  first=$(commit backend/src/toolchain.rs)
  passed "$first" "${all_jobs[@]}"
  second=$(commit rust-toolchain)
  check "backend=true frontend=true image=true" HEAD_SHA="$second" BEFORE_SHA="$first"
}

image_scan_config_runs_image_and_its_scan() {
  local head
  head=$(commit .grype.yaml)
  check "image=true image_scan=true" HEAD_SHA="$head"
}

repo_tool_config_skips_image() {
  local first second
  first=$(commit backend/src/tool_config.rs)
  passed "$first" "${all_jobs[@]}"
  second=$(commit .s10x.toml)
  check "backend=false frontend=false image=false security=true" HEAD_SHA="$second" BEFORE_SHA="$first"
}

docs_file_other_than_markdown_runs_security() {
  local first second
  first=$(commit backend/src/diagram.rs)
  passed "$first" "${all_jobs[@]}"
  second=$(commit docs/architecture/diagram.png)
  check "image=false security=true" HEAD_SHA="$second" BEFORE_SHA="$first"
}

fork_reuses_no_pass() {
  local first second
  first=$(commit backend/src/fork.rs)
  passed "$first" "${all_jobs[@]}"
  second=$(commit docs/fork.md)
  check "quick=true backend=true frontend=false image=true security=true" HEAD_SHA="$second" BEFORE_SHA="$first" FORK=true
}

moving_a_file_out_of_backend_runs_backend() {
  local first second
  first=$(commit backend/src/moved.rs)
  passed "$first" "${all_jobs[@]}"
  mkdir -p docs && git mv backend/src/moved.rs docs/moved.rs && git commit --quiet -m move
  second=$(git rev-parse HEAD)
  check "backend=true image=true security=true" HEAD_SHA="$second" BEFORE_SHA="$first"
}

a_backend_job_of_another_workflow_is_not_a_pass() {
  local first second
  first=$(commit backend/src/elsewhere.rs)
  passed "$first" quick-check
  passed_elsewhere "$first" backend-check
  second=$(commit docs/elsewhere.md)
  check "backend=true" HEAD_SHA="$second" BEFORE_SHA="$first"
}

ci_change_runs_every_job() {
  local first second
  first=$(commit docs/before_ci.md)
  passed "$first" "${all_jobs[@]}"
  second=$(commit .github/ci/changes.sh)
  check "backend=true frontend=true image=true image_scan=true security=true dependencies=true workflows=true" \
    HEAD_SHA="$second" BEFORE_SHA="$first"
}

schedule_runs_the_weekly_scans_only() {
  check "secrets=true security=true dependencies=true workflows=true image_scan_main=true backend=false image=false" \
    HEAD_SHA="$base" EVENT=schedule
}

release_pr_runs_backend_image_and_security() {
  local head
  for file in .release-please-manifest.json CHANGELOG.md Cargo.toml; do commit "$file" >/dev/null; done
  head=$(commit Cargo.lock)
  check "quick=true backend=true frontend=false image=true security=true" HEAD_SHA="$head" ACTION=opened
}

for test in $(declare -F | awk '{ print $3 }' | grep -vE '^(check|commit|passed|passed_elsewhere)$'); do
  git checkout --quiet --detach "$base"
  "$test"
done
[ "$failures" -eq 0 ] && echo "changes.sh: every test passed"
exit "$((failures > 0))"
