# 開發規範

開發者與 AI 從 `AGENTS.md` 找到 selah 中工具無法檢查的開發規範，再從 `docs/architecture/conventions.md` 讀到規範的內容與 review 檢查清單。工具能檢查的規範只寫在決定總表與工具的設定檔，所以 agent 不必讀進它們。

## Sub-features

- `agents-index`：`AGENTS.md` 的「開發規範」一節列出工具無法檢查的每條規範，並連到規範文件的對應一節。
- `checks`：規範文件只寫工具無法檢查的規範，由 review 檢查清單檢查；工具能檢查的規範列在決定總表的「工具檢查的規範」，每列寫出工具與設定它的 issue。
- `test-strategy`：規範文件寫出 TDD 流程、各種測試的範圍、寫法與門檻，以及 mutation testing 的範圍。
- `git-pr`：規範文件寫出 Conventional Commits 的 type 與 scope 規則、PR title 規則、trunk-based 的 branch 策略、code review 與資安 review 的檢查清單。
- `tool-decisions`：決定總表的「程式碼品質」一節列出 formatter、linter、coverage、mutation testing 與 commit 檢查的工具，每列有考慮過的選項。

## How to get to it (user POV)

- 在 GitHub 開啟 repo 根目錄的 `AGENTS.md`，點「開發規範」一節的連結。
- 在 GitHub 開啟 `docs/architecture/README.md`，從表格點 `conventions.md`。

## Driving it with verify-selah-docs

Preconditions:

- verify-selah-docs 的 Launch 步驟已完成。

情境：

- **AGENTS.md 的每個連結都有對應的 heading**：執行 `grep -o 'conventions.md#[^)]*' AGENTS.md | sort -u`，再對每個 anchor 確認 `docs/architecture/conventions.md` 有對應的 heading。每個 anchor 都找得到 heading。
- **規範文件只寫工具無法檢查的規範**：執行 `grep -n -E 'Clippy|oxlint|rustfmt|Prettier|commitlint|cargo-|StrykerJS|Vitest|Playwright' docs/architecture/conventions.md`。輸出是空的。
- **每條規範都有檢查**：以 `render.mjs` render `docs/architecture/conventions.md`。截圖中 code review 檢查清單的項目連到「程式設計」、「TDD 流程」、「各種測試」與「文件」。再執行 `grep -n -E '^\| (少用巢狀|Coverage 門檻|Commit message)' docs/architecture/decisions.md`。輸出三列，每列寫出工具與設定它的 issue。
- **測試策略完整**：在同一張截圖中，「各種測試」表有 Unit、Integration、E2E 與 Regression 四列，每列的範圍、寫法與門檻欄都不是空的；「Mutation testing」一節寫出範圍。
- **工具決定有列**：執行 `grep -n -E '^\| (Formatter|Linter|Mutation testing) \|' docs/architecture/decisions.md`。輸出三列，每列的「考慮過的選項」欄都不是空的。
- **README 的文件規則改成連結**：執行 `grep -n '文件規則' docs/architecture/README.md`。輸出只有連到 `conventions.md#文件` 的一行，沒有編號的規則列表。

## Gotchas

- `check-links.py` 只檢查 `docs/` 下的檔案，不檢查 `AGENTS.md`。所以第一個情境要另外檢查 `AGENTS.md` 的 anchor；略過它時，`AGENTS.md` 的連結壞掉情境仍通過。
- GitHub 產生 anchor 時把英文轉成小寫、空白轉成 `-`。Heading 改名後，`AGENTS.md` 與其他文件的連結會失效。
