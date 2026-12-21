#!/usr/bin/env bash
# Writes the "外觀改變" section from the result of ui-check: docs/architecture/conventions/git.md#ci-的檢查
#   ui-report.sh section <result.json>: prints the section, for the job summary of ui-check.
#   ui-report.sh body <result.json>: replaces the section in the body of PR $PR, or appends it, while $HEAD_SHA is
#   still the head of the PR.
# Environment: HEAD_SHA, RUN_URL; optional STORYBOOK_URL, the Storybook of main; for body also PR and
# GITHUB_REPOSITORY.
# The result comes from a run of the PR's code, so the script accepts only story IDs and a commit SHA from it.
set -euo pipefail

start='<!-- ui-changes -->'
end='<!-- /ui-changes -->'

valid() {
  jq -e '
    (.base | test("^[0-9a-f]{40}$")) and (.checked | type == "number") and (.total | type == "number") and
    ([.changed, .added, .deleted, .errors] | all(type == "array" and all(.[]; type == "string" and test("^[a-z0-9][a-z0-9-]*$"))))
  ' "$1" >/dev/null
}

# shortcut: about 100 characters per linked story, so near 530 stories the section passes the 65,536 characters that a
# PR body can hold; leave the links out when it gets that long.
section() {
  printf '%s\n## 外觀改變\n\n' "$start"
  jq -r --arg head "$HEAD_SHA" --arg run "$RUN_URL" --arg storybook "${STORYBOOK_URL:-}" '
    def plain: "`\(.)`";
    def link: if $storybook == "" then plain else "[\(.)](\($storybook | rtrimstr("/"))/?path=/story/\(.))" end;
    def list(title; item): "- \(title)（\(length)）" + (if length == 0 then "：無" else "" end), (.[] | "  - \(item)");
    "`ui-check` 比對 head `\($head[0:7])` 與 merge-base `\(.base[0:7])` 的 \(.checked) 個 story，head 共有 \(.total) 個 story：[run](\($run))\n",
    if $storybook != "" and (.changed + .deleted | length) > 0 then
      "連結開啟 `main` 的 Storybook：PR 合併前顯示修改前的外觀。修改後的外觀在 run 的 artifact `ui-diff`。\n"
    else empty end,
    (.changed | list("外觀改變"; link)),
    (.added | list("新增"; plain)),
    (.deleted | list("刪除"; link)),
    (.errors | select(length > 0) | list("無法截圖"; plain))
  ' "$1"
  printf '%s\n' "$end"
}

# Prints the body with the section in place of the old one, or after the body when it has none.
replaced() {
  awk -v start="$start" -v end="$end" -v file="$2" -v closed="$(grep -cxF -- "$end" "$1")" '
    function put() { while ((getline line < file) > 0) print line; done = 1 }
    $0 == start && closed { skip = 1; put(); next }
    skip && $0 == end { skip = 0; next }
    !skip { print }
    END { if (!done) { print ""; put() } }
  ' "$1"
}

usage() { echo "usage: ui-report.sh section|body <result.json>" >&2; exit 2; }
[ "$#" -eq 2 ] || usage
valid "$2" || { echo "the result of ui-check is not valid: $2" >&2; exit 1; }
case "$1" in
  section) section "$2" ;;
  body)
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    gh api "repos/$GITHUB_REPOSITORY/pulls/$PR" >"$work/pr.json"
    if [ "$(jq -r .head.sha "$work/pr.json")" != "$HEAD_SHA" ]; then
      echo "PR #$PR has a newer head than $HEAD_SHA; the run of that head writes the section"
      exit 0
    fi
    jq -r '.body // ""' "$work/pr.json" | tr -d '\r' >"$work/body.md"
    section "$2" >"$work/section.md"
    replaced "$work/body.md" "$work/section.md" >"$work/new.md"
    gh api --method PATCH "repos/$GITHUB_REPOSITORY/pulls/$PR" -F "body=@$work/new.md" --silent
    ;;
  *) usage ;;
esac
