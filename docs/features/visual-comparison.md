# 視覺比對

開發者與需求方在 PR 看到每個 story 外觀的變化。CI 的 required check `ui` 在同一個 Playwright container 對 PR head 與 merge-base 的 story 截圖，再逐像素比對兩邊的截圖。Git 不保存任何截圖。PR 沒有 label `ui-change`，而 story 的外觀改變時，`ui` 失敗。

## Sub-features

- `visual.compare`：`ui` 比對 PR 影響的 story 在 PR head 與 merge-base 的截圖。截圖有一個像素不同，而 PR 沒有 label `ui-change` 時，它失敗。
- `visual.label`：PR 加上 label `ui-change` 時，`ui` 再執行一次，外觀改變不使它失敗。
- `visual.diff`：`ui` 上傳 artifact `ui-diff`，其中有外觀改變的 story 修改前、修改後與差異的圖，以及新增的 story 的圖。
- `visual.report`：`ui` 把外觀改變、新增與刪除的 story ID 寫進 job summary。Workflow `UI report` 把同樣的 story ID 寫進 PR body 的「外觀改變」區塊。
- `visual.added-deleted`：新增或刪除 story 不使 `ui` 失敗，`ui` 把它列為新增或刪除。
- `visual.scope`：PR 修改 design token、Storybook 的設定或 `pnpm-lock.yaml` 時，`ui` 比對每個 story。PR 修改 Playwright container 或比對的 script 時，`ui` 只比對 PR 影響的 story。PR 沒有修改前端的檔案時，`ui` skipped，不擋下合併。
- `visual.cache`：`ui` 把 merge-base 的截圖存進 Actions cache。同一個 PR 之後以同一個 merge-base 執行時，`ui` 從 cache 讀取 merge-base 的截圖，不建置 merge-base 的 Storybook。

## How to get to it (user POV)

在 PR body 的「外觀改變」區塊看外觀改變的 story。在 PR 的 Checks 開啟 `ui` 的 run，從 artifact `ui-diff` 下載差異的圖。加上 label 的步驟見 [`AGENTS.md`](../../AGENTS.md#設計系統)。

## Driving it with verify-selah

Preconditions:

- 這些 scenario 不需要 verify-selah 的 Launch。
- 除了「PR body 的區塊」，每個 scenario 從 PR 的 branch 開一個測試 branch 與 draft PR，結束後刪除測試 branch。

Scenario：

- **外觀改變時 `ui` 失敗**：把 `frontend/packages/ui/src/Button.tsx` 的一個 variant 改用另一個 color token，push 並開 draft PR。`ui` 失敗，log 有 `checking <N> of <M> stories`，N 小於 M，以及 `the story looks different, and the PR lacks the label ui-change: <story id>`。Artifact `ui-diff` 有該 story 的 `-expected.png`、`-actual.png` 與 `-diff.png`。
- **加上 label 後 `ui` 通過**：在上一個 scenario 的 PR 加上 label `ui-change`。新的 `ui` 通過，job summary 的「外觀改變」列出同樣的 story ID。
- **新增與刪除的 story**：在 `Button.stories.tsx` 新增一個 story，並刪除另一個 story 檔的一個 story，push。`ui` 通過，job summary 把前者列為新增，後者列為刪除。
- **全部的 story 與時間上限**：修改 `frontend/packages/tokens/tokens/semantic.json`，push。`ui` 比對全部的 story（log 有 `checking <M> of <M> stories`），並在 10 分鐘內結束。
- **同一個 commit 的結果相同，第二次的 base 來自 cache**：在 `ui` 執行過的 run 頁面以 Re-run jobs 重跑 `ui`。兩次的結論與 job summary 相同。第二次的 log 有 `base <merge-base SHA>: screenshots from the cache`。
- **PR body 的區塊**：`ui` 在 `main` 上的 workflow `UI report` 存在之後執行。`UI report` 的 run 結束後，PR body 在 `<!-- ui-changes -->` 與 `<!-- /ui-changes -->` 之間列出與 job summary 相同的 story ID。之後的 commit 改變其他 story 時，這個區塊列出新的結果。
- **沒有前端的修改**：開一個只修改 `docs/` 的 PR。`ui` 顯示 skipped，merge box 不因 `ui` 擋下合併。

## Gotchas

- `ui` 只在 CI 的 Playwright container 截圖。本機執行 `MERGE_BASE=<commit> pnpm visual` 時，兩邊的截圖都在本機截，但 Chromium 與字型與 CI 不同。
- `workflow_run` 只執行 `main` 上的 workflow，所以「PR body 的區塊」在這個 workflow 合併進 `main` 之後才成立。來自 fork 的 PR 沒有這個區塊。
- 有人改寫整個 PR body 時，例如 s10x 寫交付報告，這個區塊消失。編輯 PR 觸發的 CI run 結束後，`UI report` 以同一個 head 最新的 `ui-result` 寫回這個區塊。
- Actions cache 中 PR 寫入的 cache 只有同一個 PR 讀得到，所以另一個 PR 以同一個 merge-base 執行時，`ui` 仍然建置 merge-base 的 Storybook。
- PR 有 label `ui-change`，`ui` 在同一個 PR 較早的 commit 通過，而之後的 commit 沒有修改它的輸入時，`ui` 顯示 skipped。PR 沒有這個 label 時，`ui` 不沿用先前的通過。這時重跑要選 `ui` 實際執行的 run。
- `quick` 失敗時，`ui` 也 skipped。「沒有前端的修改」只在 `quick` 通過時成立，例如修改的 Markdown 要符合 Prettier。
