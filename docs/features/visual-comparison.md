# 視覺比對

開發者與需求方在 PR 看到每個元件外觀的變化。CI 的 required check `ui` 對 PR 影響的 story 截圖，再與 `frontend/apps/storybook/visual/baselines/` 的基準圖逐像素比對。截圖與基準圖不同時，`ui` 失敗，並提供修改前、修改後與差異的圖。

## Sub-features

- `visual.compare`：`ui` 比對 PR 影響的 story 與基準圖。截圖與基準圖有一個像素不同時，它失敗。
- `visual.diff`：`ui` 失敗時上傳 artifact `ui-diff`（修改前、修改後與差異的圖）與 `ui-baselines`（修改後的圖）。
- `visual.missing`：Story 沒有基準圖，或基準圖沒有 story 時，`ui` 失敗並寫出該 story 或基準圖。
- `visual.scope`：PR 修改 design token、Storybook 的設定、視覺比對的程式、`ci.yml` 或 `pnpm-lock.yaml` 時，`ui` 比對每個 story。PR 沒有修改前端的檔案時，`ui` skipped，不擋下合併。

## How to get to it (user POV)

在 PR 的 Checks 開啟 `ui` 的 run，從它的 artifact 下載差異的圖。更新基準圖的步驟見 [`AGENTS.md`](../../AGENTS.md#設計系統)。

## Driving it with verify-selah

Preconditions:

- 這些 scenario 不需要 verify-selah 的 Launch。
- 每個 scenario 從 `main` 開一個 branch 與 draft PR，結束後刪除 branch。

Scenario：

- **外觀改變時 `ui` 失敗**：把 `frontend/packages/ui/src/Button.tsx` 的一個 variant 改用另一個 color token，不更新基準圖，push 並開 draft PR。`ui` 在 2 分鐘內失敗，只比對 Button 的 story。Artifact `ui-diff` 有該 story 的 `-expected.png`、`-actual.png` 與 `-diff.png`，`ui-baselines` 有修改後的圖。
- **更新基準圖後 `ui` 通過**：依 [`AGENTS.md`](../../AGENTS.md#設計系統) 下載 `ui-baselines`，commit 並 push。`ui` 通過，PR 的 Files changed 顯示每張基準圖修改前後的圖。
- **新的 story 沒有基準圖**：在 `Button.stories.tsx` 新增一個 story，push。`ui` 失敗，log 有 `story without a baseline: <story id>`。
- **全部的 story 與時間上限**：修改 `frontend/packages/tokens/tokens/semantic.json`，push。`ui` 比對全部的 story（log 有 `checking <N> of <N> stories`），並在 5 分鐘內結束。
- **同一個 commit 的截圖相同**：在 `ui` 通過的 run 頁面以 Re-run jobs 重跑 `ui`。它再次通過，所以兩次的截圖與基準圖逐像素相同。
- **沒有前端的修改**：開一個只修改 `docs/` 的 PR。`ui` 顯示 skipped，merge box 不因 `ui` 擋下合併。

## Gotchas

- `ui` 只在 CI 的 Playwright container 截圖。本機的截圖與基準圖的字型 rendering 不同，所以在本機執行 `pnpm visual` 失敗，原因與元件無關。
- `ui` 的 run 先下載 Playwright 的 container image。GitHub 的 runner 下載慢時，時間上限的 scenario 失敗，原因與比對無關。
- 「同一個 commit 的截圖相同」只在 `ui` 實際比對 story 時有意義。PR 沒有影響任何 story 時，log 是 `checking 0 of <N> stories`，重跑不比對任何圖。
- `ui` 在同一個 PR 較早的 commit 通過，而之後的 commit 沒有修改它的輸入時，`ui` 顯示 skipped。這時重跑要選 `ui` 實際執行的 run。
- `quick` 失敗時，`ui` 也 skipped。「沒有前端的修改」只在 `quick` 通過時成立，例如修改的 Markdown 要符合 Prettier。
