# 設計系統

開發者與 AI 在 `@selah/tokens`、`@selah/ui` 與 `@selah/ui-domain` 新增 design token 與元件，並在 Storybook 查看與測試它們。Lint、token 的對比檢查與分層檢查擋下 design token 以外的值與跨層的匯入，所以每個畫面使用同一組 token 與元件。

## Sub-features

- `ds.tokens`：`pnpm --filter @selah/tokens build` 從 `frontend/packages/tokens/tokens/*.json` 的 DTCG JSON 產生 CSS 變數、Tailwind 的 `@theme` 與自架字型的 CSS。
- `ds.contrast`：`pnpm --filter @selah/tokens check` 在淺色與深色主題檢查每一組 token 的對比，也檢查疊加 `pressed` 等狀態的 token 後的對比，失敗時寫出組、主題與狀態。
- `ds.storybook`：`pnpm build` 建置 Storybook，它顯示 Button、Icon 與 design token 的頁面，工具列切換淺色與深色主題。
- `ds.image`：`main` 的每個 commit 有一個只含 Storybook 靜態檔的 image `ghcr.io/saltchang/selah-storybook`，它在 port `8080` 提供與 `pnpm build` 相同的 Storybook。
- `ds.stories`：`pnpm stories` 在 Chromium 執行受影響的 story 檔並檢查 WCAG 2.2 AA，`pnpm stories:all` 執行全部的 story。
- `ds.ai`：`pnpm components` 列出元件、story 與 props，`pnpm screenshot` 取得一個 story 的截圖，兩者結束時不留下 process。
- `ds.lint`：`pnpm lint` 擋下 design token 以外的 class 與值、base token、元件的 `style` prop 與 CSS 檔，以及在 JSON 以外設定的 token，並對 client 的 `ui` 中原生的互動元素顯示警告。
- `ds.layers`：`pnpm lint:layers` 依[設計系統](../architecture/design-system.md)的分層表擋下跨層的匯入。
- `ds.visual`：CI 的 required check `ui` 把 PR 影響的 story 與 `frontend/apps/storybook/visual/baselines/` 的基準圖比對，不同時失敗並提供修改前、修改後與差異的圖。

## How to get to it (user POV)

在 `frontend/apps/storybook` 執行 `pnpm build`，再開啟 `storybook-static/index.html`。Storybook 的 image 在 `main` 的 CI run 的 job summary 中，或以 `docker pull ghcr.io/saltchang/selah-storybook:main` 取得。在 repo 的根目錄執行 `pnpm lint` 與 `pnpm lint:layers`。AI 使用的指令與更新基準圖的步驟見 [`AGENTS.md`](../../AGENTS.md#設計系統)。在 PR 的 Checks 開啟 `ui` 的 run，從它的 artifact 下載差異的圖。

## Driving it with verify-selah

Preconditions:

- 已執行 `pnpm install`，並以 `pnpm exec playwright install chromium` 安裝 Chromium。
- 這些 scenario 不需要 verify-selah 的 Launch。
- 「Storybook 的 image」需要 Docker 與 buildx。
- 修改檔案的 scenario 在結束後以 `git checkout -- <檔案>` 還原。
- 視覺比對的 scenario 從 `main` 開一個 branch 與 draft PR，結束後刪除 branch。

Scenario：

- **Storybook 與主題**：在 `frontend/apps/storybook` 執行 `pnpm build` 與 `pnpm screenshot <story id>`，以 `pnpm components` 輸出的 Button 與 design token 頁面的 story ID 各取一張截圖。Button 的 story 有 `primary`、`secondary`、`ghost`、`danger`、`icon`、`floating` 與 `chip` 七個 variant，每個 variant 有淺色與深色各一個 story。Design token 的頁面以 Inter、Noto Sans TC 與 JetBrains Mono 顯示文字，截圖時沒有向其他 origin 發出請求。
- **Storybook 的 image**：在 repo 的根目錄執行 `docker buildx build --file deploy/storybook.Dockerfile --tag selah-storybook:dev --load .`，再執行 `docker run --detach --name selah-storybook --read-only --tmpfs /tmp --publish 127.0.0.1:18081:8080 selah-storybook:dev`。以瀏覽器開啟 `http://127.0.0.1:18081/`，它顯示 Storybook，側欄有 Button、Icon 與 design token 的頁面；`/iframe.html` 與 `/index.json` 回 `200`。結束後執行 `docker rm --force selah-storybook`。
- **Token 的 alias**：把 `frontend/packages/tokens/tokens/semantic.json` 中一個 semantic token 的 alias 改指另一個 base token，再執行 `pnpm --filter @selah/tokens build`。`frontend/packages/tokens/dist/tokens.css` 的 CSS 變數與 `dist/tailwind.css` 的 `@theme` 改成新的值。
- **對比檢查**：把 `ink-faint` 的深色值改成接近 `card` 的顏色，再執行 `pnpm --filter @selah/tokens check; echo "exit $?"`。輸出有一列 `ink-faint on card (dark theme): <比值>:1, needs at least 3:1`，`exit` 後的數字是 1。還原後輸出沒有任何一列，數字是 0。
- **Lint 擋下 token 以外的值**：在 `frontend/packages/ui/src/Button.tsx` 的 class 加上 `bg-blue-600`、`text-[13px]` 或 `bg-navy-900`，或在 `frontend/apps/web/src` 的 CSS 寫 `--color-ink: #000`，再在 repo 的根目錄執行 `pnpm lint`。它失敗，並寫出檔案、行號與該 class 或變數。
- **原生互動元素的警告**：在 `frontend/apps/web/src/ui` 的元件寫 `<button>`，再執行 `pnpm lint`。它顯示警告。
- **分層檢查**：在 `frontend/packages/ui/src/Icon.tsx` 匯入 `@tanstack/react-router`、`@lingui/core` 或 `@selah/ui-domain`，或在 `frontend/apps/web/src/ui` 從 `react-aria-components` 匯入 `Button`，再執行 `pnpm lint:layers`。它失敗，並寫出違反的規則與檔案。
- **受影響的 story**：在 `frontend/apps/storybook` 執行 `systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 -p AllowedCPUs=0-1 -- pnpm stories`。修改 `Button.tsx` 後，它只執行 `Button.stories.tsx`，並在 30 秒內結束。修改 `semantic.json` 後，它執行全部的 story，並在 2 分鐘內結束。一個 story 有 WCAG 2.2 AA 的違規時，它失敗並寫出該 story。
- **外觀改變時 `ui` 失敗**：把 `frontend/packages/ui/src/Button.tsx` 的一個 variant 改用另一個 color token，不更新基準圖，push 並開 draft PR。`ui` 在 2 分鐘內失敗，只比對 Button 的 story。Artifact `ui-diff` 有該 story 的 `-expected.png`、`-actual.png` 與 `-diff.png`，`ui-baselines` 有修改後的圖。
- **更新基準圖後 `ui` 通過**：依 [`AGENTS.md`](../../AGENTS.md#設計系統) 下載 `ui-baselines`，commit 並 push。`ui` 通過，PR 的 Files changed 顯示每張基準圖修改前後的圖。
- **新的 story 沒有基準圖**：在 `Button.stories.tsx` 新增一個 story，push。`ui` 失敗，log 有 `story without a baseline: <story id>`。
- **全部的 story 與時間上限**：修改 `frontend/packages/tokens/tokens/semantic.json`，push。`ui` 比對全部的 story（log 有 `checking <N> of <N> stories`），並在 5 分鐘內結束。
- **同一個 commit 的截圖相同**：在 `ui` 通過的 run 頁面以 Re-run jobs 重跑 `ui`。它再次通過，所以兩次的截圖與基準圖逐像素相同。
- **沒有前端的修改**：開一個只修改 `docs/` 的 PR。`ui` 顯示 skipped，merge box 不因 `ui` 擋下合併。

## Gotchas

- `pnpm stories` 只看沒有 commit 的修改。修改已 commit 時，它不執行任何 story 就通過，所以檢查已 commit 的修改要用 `pnpm stories:all`。
- `pnpm screenshot` 讀 `storybook-static`。沒有重新執行 `pnpm build` 時，截圖顯示舊的元件，scenario 會在元件壞掉時通過。
- 沒有 Docker 的機器不能執行「Storybook 的 image」。這時以 PR 的 `image` job 的「Run the Storybook image」步驟為證據，它讀取同樣的三個頁面，但不以瀏覽器開啟。
- 機器同時執行其他重的工作時，「受影響的 story」會超過時間上限，原因與設計系統無關。
- `ui` 只在 CI 的 Playwright container 截圖。本機的截圖與基準圖的字型 rendering 不同，所以在本機執行 `pnpm visual` 失敗，原因與元件無關。
- `ui` 的 run 先下載 Playwright 的 container image。GitHub 的 runner 下載慢時，時間上限的 scenario 失敗，原因與比對無關。
- 「同一個 commit 的截圖相同」只在 `ui` 實際比對 story 時有意義。PR 沒有影響任何 story 時，log 是 `checking 0 of <N> stories`，重跑不比對任何圖。
