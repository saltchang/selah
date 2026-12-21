#!/usr/bin/env bash
# Tests ui-report.sh. A stub gh serves a PR from pr.json and records the body that ui-report.sh sends.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/ui-report.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
cat >"$work/bin/gh" <<'EOF'
#!/usr/bin/env bash
if [ "$2" = --method ]; then
  for arg in "$@"; do case "$arg" in body=@*) cp "${arg#body=@}" "$WORK/sent.md" ;; esac; done
else
  cat "$WORK/pr.json"
fi
EOF
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH" WORK=$work GITHUB_REPOSITORY=owner/repo PR=7 RUN_URL=https://example.com/run
head=1111111111111111111111111111111111111111
base=2222222222222222222222222222222222222222
export HEAD_SHA=$head

failures=0
fail() { echo "FAIL ${FUNCNAME[1]}: $1"; failures=$((failures + 1)); }
result() { jq -n --arg base "$base" "{base: \$base, checked: 2, total: 9, changed: [], added: [], deleted: [], errors: []} + $1" >"$work/result.json"; }
pr() { jq -n --arg sha "$2" --arg body "$1" '{head: {sha: $sha}, body: $body}' >"$work/pr.json"; }

section_lists_each_kind_of_story() {
  result '{changed: ["button--primary", "button--ghost"], added: ["card--default"]}'
  local out
  out=$("$script" section "$work/result.json")
  [[ $out == *$'\n- 外觀改變（2）\n  - `button--primary`\n  - `button--ghost`\n- 新增（1）\n  - `card--default`\n'* ]] || fail "lists: $out"
  grep -qF -- '- 刪除（0）：無' <<<"$out" || fail "deleted: $out"
  grep -qF -- '比對 head `1111111` 與 merge-base `2222222` 的 2 個 story' <<<"$out" || fail "summary: $out"
}

section_links_the_stories_that_main_has() {
  result '{changed: ["button--primary"], added: ["card--default"], deleted: ["icon--decorative"]}'
  local out
  out=$(STORYBOOK_URL=https://storybook.example/ "$script" section "$work/result.json")
  grep -qxF -- '  - [button--primary](https://storybook.example/?path=/story/button--primary)' <<<"$out" || fail "changed: $out"
  grep -qxF -- '  - [icon--decorative](https://storybook.example/?path=/story/icon--decorative)' <<<"$out" || fail "deleted: $out"
  grep -qxF -- '  - `card--default`' <<<"$out" || fail "added: $out"
}

section_refuses_a_story_id_with_markdown() {
  result '{changed: ["x](https://evil.example)"]}'
  if "$script" section "$work/result.json" >/dev/null 2>&1; then fail "accepted the result"; fi
}

body_appends_the_section_after_the_report() {
  result '{added: ["card--default"]}'
  pr $'## Summary\r\n\r\nThe report.' "$head"
  rm -f "$work/sent.md"
  "$script" body "$work/result.json" >/dev/null
  [ "$(head -3 "$work/sent.md")" = $'## Summary\n\nThe report.' ] || fail "report changed: $(cat "$work/sent.md")"
  grep -qxF -- '  - `card--default`' "$work/sent.md" || fail "no section: $(cat "$work/sent.md")"
}

body_replaces_the_old_section() {
  result '{deleted: ["icon--decorative"]}'
  pr $'Report.\n\n<!-- ui-changes -->\nold\n<!-- /ui-changes -->\n\nAfter.' "$head"
  rm -f "$work/sent.md"
  "$script" body "$work/result.json" >/dev/null
  grep -q '^old$' "$work/sent.md" && fail "kept the old section"
  [ "$(grep -cx '<!-- ui-changes -->' "$work/sent.md")" = 1 ] || fail "not one section: $(cat "$work/sent.md")"
  grep -qxF -- '  - `icon--decorative`' "$work/sent.md" || fail "no new section"
  [ "$(tail -1 "$work/sent.md")" = After. ] || fail "lost the text after the section"
}

body_skips_a_result_of_an_old_head() {
  result '{}'
  pr 'Report.' 3333333333333333333333333333333333333333
  rm -f "$work/sent.md"
  "$script" body "$work/result.json" >/dev/null
  [ ! -e "$work/sent.md" ] || fail "updated the body"
}

body_keeps_the_text_after_a_start_marker_without_an_end() {
  result '{}'
  pr $'Report.\n\n<!-- ui-changes -->\nAfter.' "$head"
  rm -f "$work/sent.md"
  "$script" body "$work/result.json" >/dev/null
  grep -qx 'After.' "$work/sent.md" || fail "lost the text after the marker: $(cat "$work/sent.md")"
}

section_lists_each_kind_of_story
section_links_the_stories_that_main_has
section_refuses_a_story_id_with_markdown
body_appends_the_section_after_the_report
body_replaces_the_old_section
body_skips_a_result_of_an_old_head
body_keeps_the_text_after_a_start_marker_without_an_end

[ "$failures" -eq 0 ] && echo "ui-report.sh: all tests passed"
exit "$failures"
