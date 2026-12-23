# Board

需求方與開發者在 Storybook 的 Board 查看所有頁面與元件。Board 在一張畫布上以即時的 story 排出每個頁面的[六種畫面](../architecture/design-system.md#六種畫面)，以及每個元件的 story。CI 另外檢查每個頁面在 320 px 到 2560 px 之間不需要左右捲動。

## Sub-features

- `board.pages`：Board 以六種畫面的代表尺寸顯示每個頁面的 story。`apps/web` 的每個 route 都有一個頁面的 story。
- `board.components`：Board 顯示每個元件既有的 story。只用來測試的 story 不在 Board 上。縮放低於 25% 時，Board 只顯示元件的名稱與空白的外框。
- `board.zoom`：使用者以滾輪、方向鍵或拖曳畫布的空白處平移畫布，以 Ctrl 或 ⌘ 加滾輪或工具列縮放。放大到 400% 時，畫面仍然是即時的 iframe，文字清楚。
- `board.lazy`：畫布外的畫面不載入 iframe。
- `board.height`：每個畫面的高度依內容調整，內容不被裁切。
- `board.globals`：Board 的畫面使用 Storybook 工具列選擇的主題與語系。
- `board.changes`：在 PR 的 Storybook artifact 中，Board 把外觀改變的 story 排在最前面。使用者可以把它們切換成即時、修改前或修改後的圖。
- `board.widths`：CI 在 320 px 到 2560 px 之間每 16 px 檢查每個頁面的 story。頁面需要左右捲動時，`ui-check` 失敗，並列出頁面與寬度。
- `board.artifact`：`ui-check` 把 PR 的 Storybook 上傳成 artifact `storybook`，並把連結寫進 job summary。

## How to get to it (user POV)

在 Storybook 的側欄選 Board。取得 Storybook 有三種方式：

- 在 PR 的 `ui-check` 的 job summary 下載 artifact，解壓縮後以靜態伺服器開啟。
- 開啟 dev 環境的 Storybook，它是 `main` 的內容。
- 在 `frontend/apps/storybook` 執行 `pnpm build`，再以靜態伺服器開啟 `storybook-static`。

## Driving it with verify-selah

Preconditions:

- 已執行 `pnpm install`，並以 `pnpm exec playwright install chromium` 安裝 Chromium。
- 這些 scenario 不需要 verify-selah 的 Launch。
- 指令在 `frontend/apps/storybook` 執行，而且已執行 `pnpm build`。
- 手動操作的 scenario 需要靜態伺服器：`pnpm exec vite preview --outDir storybook-static --host 127.0.0.1 --port 6007 --strictPort`。結束後停止它。`pnpm e2e` 自己啟動伺服器，所以執行它之前也停止它。
- 「PR 的 artifact」需要一個 `ui-check` 已執行的 PR，而且該 PR 改變至少一個 story 的外觀。

Scenario：

- **所有頁面與元件**：執行 `pnpm e2e board.spec.ts`。全部的測試通過：每個 route 的頁面出現六次，每個元件的 story 都在 Board 上，只用來測試的 story 不在 Board 上，GridList 的畫面與它的內容同高。
- **放大後的文字清楚**：以瀏覽器開啟 `http://127.0.0.1:6007/iframe.html?id=board--default&viewMode=story`，在工具列把縮放設為 400%，再平移到一個頁面。頁面的文字邊緣清楚。頁面中的按鈕可以按。`document.querySelectorAll("[data-story] iframe").length` 只計入畫布上看得見的畫面。
- **主題**：在同一個網址加上 `&globals=theme:dark`。Board 與每個載入的 iframe 都顯示深色主題。
- **每個寬度**：執行 `pnpm e2e pages.spec.ts`。每個頁面的 story 在 141 個寬度都通過，測試在 30 秒內結束。
- **找到水平溢出**：在 `frontend/apps/web/src/ui/NotFound.tsx` 的頁面加上一個 `w-[400px]` 的 `div`，執行 `pnpm build` 與 `pnpm e2e pages.spec.ts`。`pages-notfound--default` 的測試失敗，並列出 320 px。結束後以 `git checkout -- <檔案>` 還原。
- **PR 的 artifact**：以 `gh run download <run id> --name storybook --dir <新的目錄>` 下載，並以靜態伺服器開啟。Board 最前面是外觀改變的 story，標示「外觀改變」。選「修改前」與「修改後」時，它們顯示對應的圖。

## Gotchas

- 以 `file://` 開啟 `index.html` 時，瀏覽器擋下 module script 與 `fetch`，Board 是空白的。
- `pnpm e2e` 測試現有的 `storybook-static`，不重新建置它。修改程式後沒有執行 `pnpm build` 時，它測試舊的內容。
- 已載入的畫面收到拖曳與點擊，所以在畫面上拖曳不平移畫布。滾輪在畫面上一律平移畫布，所以 GridList 等在自己的範圍內捲動的 story，以 focus 後的方向鍵或捲軸捲動。
- 沒有外觀改變的 story 時，Board 沒有「外觀改變的畫面」的切換。本機的建置也沒有它。
- 新的 story 沒有修改前的圖，所以 Board 不把它標示為「外觀改變」。
- `div` 沒有高度時，Chromium 不把它計入 `scrollWidth`，所以「找到水平溢出」的 `div` 要有文字。
