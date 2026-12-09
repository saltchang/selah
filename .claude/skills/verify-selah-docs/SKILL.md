---
name: verify-selah-docs
description: Verify selah's design documents and decision table (docs/architecture) the way a developer reads them on GitHub - render them with GitHub's Markdown API and mermaid, screenshot them, check every link and anchor, and rerun a spike from its tag. Use when a change adds or edits files under docs/, or a scenario says "open ... on GitHub" or "run the spike".
---

# Verify selah docs

Until the project skeleton exists (#4), selah has no running app. Its user interface is the Markdown in `docs/` as GitHub shows it, plus the spikes on the `spike-*` tags. This skill renders the docs the way GitHub does and reruns spikes.

Paths below are relative to the root of the worktree under test. `$SKILL` is `.claude/skills/verify-selah-docs`. `$EVIDENCE` is the evidence directory (see [Evidence](#evidence)). `$SCRATCH` is a directory outside the repo for temporary worktrees, such as `~/.cache/verify-selah-docs-scratch`.

The commands use `systemd-run --user --scope` to cap memory, so a runaway render or spike cannot exhaust the host. On a machine without systemd, run the same command without the `systemd-run ... --` prefix.

## Launch

1. Fetch the spike tags, so tag links resolve: `git fetch origin --tags`.
2. Install the render tools once. The script prints the tools directory; it reuses an earlier install:

   ```sh
   TOOLS=$($SKILL/scripts/setup.sh)
   ```

   It installs Playwright with headless Chromium, mermaid and github-markdown-css into `~/.cache/verify-selah-docs`, outside the repo (set `VERIFY_TOOLS` to change it).

3. Ready when `ls $TOOLS/node_modules/mermaid/dist/mermaid.min.js` prints the path and `gh auth status` shows a logged-in account (the GitHub Markdown API needs it).

## Health check

Read-only: `gh api markdown -f text='# ok' -f mode=gfm` prints `<h1>ok</h1>`, and `git rev-parse HEAD` is the commit under test.

## Drive

| What a scenario asks                                   | Command                                                                                                                                                  |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open a document on GitHub, see its diagrams and tables | `systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 -- node $SKILL/scripts/render.mjs "$TOOLS" "$EVIDENCE" docs/architecture/<file>.md` |
| Follow the links of the index or of the decision table | `python3 -I $SKILL/scripts/check-links.py .`                                                                                                             |
| Find a term, a table row or a section                  | `grep -n '<text>' docs/architecture/*.md`                                                                                                                |
| Run a spike from a link in the decision table          | See [spikes.md](spikes.md)                                                                                                                               |

`render.mjs` takes several files in one call. It exits with code 1 when a Mermaid diagram does not parse, and prints the error. `check-links.py` exits with code 1 on a missing file, a missing heading anchor, or a spike tag link whose tag or path does not exist.

Read the screenshot to judge what a reader sees: the diagram is drawn (not raw code), the boxes and labels are the ones the scenario names, and tables have their columns.

## Evidence

Write evidence to the directory the caller names, or by default to `.s10x/evidence/` in the worktree.

- `render.mjs` writes `<name>.png` (full-page screenshot) and `<name>.html` (the rendered page) for each file, and prints the number of diagrams, tables and errors. Save that output as `render.txt`.
- Save the output of `check-links.py` as `links.txt`.
- For a spike, save the full output of its `run.sh` as `spike-<name>.txt`.
- For a `grep`, save the command and its output in the scenario's text file.

## Cleanup

- The render and link checks leave no process behind.
- A spike run stops its own PostgreSQL cluster. Remove only the temporary worktree that [spikes.md](spikes.md) told you to add: `git worktree remove --force <dir>`.
- Keep the evidence and the tools directory.
