#!/usr/bin/env bash
# Tests promote-check.sh with a stub of gh that answers each API path from a JSON file.
set -euo pipefail

dir="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin" "$work/api"
cat >"$work/bin/gh" <<'STUB'
#!/usr/bin/env bash
# gh api [--paginate] <path> --jq <filter>
filter=.
while [ "$#" -gt 0 ]; do
  case $1 in
    api | --paginate) shift ;;
    --jq) filter=$2 && shift 2 ;;
    *) path=$1 && shift ;;
  esac
done
file="$API/${path//[\/?&=]/_}.json"
[ -f "$file" ] || echo '[]' >"$file"
jq --raw-output "$filter" "$file"
STUB
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH" API="$work/api" GITHUB_REPOSITORY=saltchang/selah
digest=sha256:$(printf 'a%.0s' {1..64})
other=sha256:$(printf 'b%.0s' {1..64})
api=$work/api/repos_saltchang_selah

# given <beta deployment statuses of 0.4.0, as "state digest" pairs> <stable versions>
given() {
  rm -f "$work"/api/*
  echo '[{"id": 7}]' >"${api}_deployments_environment_beta_ref_v0.4.0.json"
  local statuses=$1 stable=$2 statuses_json='' releases=()
  # shellcheck disable=SC2086 # one word per state and digest
  set -- $statuses
  while [ "$#" -gt 0 ]; do statuses_json+="{\"state\":\"$1\",\"description\":\"$2\"}," && shift 2; done
  echo "[${statuses_json%,}]" >"${api}_deployments_7_statuses.json"
  for version in $stable; do releases+=("{\"tag_name\":\"v$version\",\"draft\":false,\"prerelease\":false}"); done
  releases+=('{"tag_name":"v9.0.0","draft":false,"prerelease":true}' '{"tag_name":"v9.1.0","draft":true,"prerelease":false}')
  printf '%s\n' "${releases[@]}" | jq --slurp . >"${api}_releases_per_page_100.json"
}

failures=0
# expect <version> <exit code> <text in the output>
expect() {
  local output code=0
  output=$("$dir/promote-check.sh" "$1" "$digest" 2>&1) || code=$?
  if [ "$code" != "$2" ] || ! grep --quiet --fixed-strings "$3" <<<"$output"; then
    printf 'FAIL %s: exited %s and printed "%s", expected %s and "%s"\n' "$1" "$code" "$output" "$2" "$3"
    failures=$((failures + 1))
  fi
}

given "success $digest" "0.3.0 0.3.10"
expect 0.4.0 0 "0.4.0 can become stable"
given "inactive $digest success $digest" ""
expect 0.4.0 0 "0.4.0 can become stable"
given "success $digest" "0.4.0"
expect 0.4.0 0 "0.4.0 can become stable"
given "failure $digest" "0.3.0"
expect 0.4.0 1 "no successful beta deployment of 0.4.0 runs $digest"
given "success $other" "0.3.0"
expect 0.4.0 1 "no successful beta deployment of 0.4.0 runs $digest"
given "success $digest" "0.10.0"
expect 0.4.0 1 "0.4.0 is older than the stable version 0.10.0"
expect v0.4.0 1 "v0.4.0 is not a version X.Y.Z"

[ "$failures" -eq 0 ] && echo "promote-check.sh: every test passed"
exit "$((failures > 0))"
