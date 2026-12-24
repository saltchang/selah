# 設計系統

開發者與 AI 在 `@selah/tokens`、`@selah/ui` 與 `@selah/ui-domain` 新增 design token 與元件，並在 Storybook 查看與測試它們。Lint、token 的對比檢查與分層檢查擋下 design token 以外的值與跨層的匯入，所以每個畫面使用同一組 token 與元件。

## Sub-features

- `ds.tokens`：`pnpm --filter @selah/tokens build` 從 `frontend/packages/tokens/tokens/*.json` 的 DTCG JSON 產生 CSS 變數、Tailwind 的 `@theme` 與自架字型的 CSS。
- `ds.contrast`：`pnpm --filter @selah/tokens check` 在淺色與深色主題檢查每一組 token 的對比，也檢查疊加 `pressed` 等狀態的 token 後的對比，失敗時寫出組、主題與狀態。
- `ds.storybook`：`pnpm build` 建置 Storybook，它顯示元件與 design token 的頁面，工具列切換淺色與深色主題，以及 `zh-Hant-TW` 與 `en` 的語系。只用來測試的 story 不在側欄，`pnpm stories:all` 執行它們。
- `ds.forms`：`@selah/ui` 的「動作與表單」元件（Link、ToggleButton、TextField、SearchField、NumberField、Select、DeferredSelect、ComboBox、CheckboxGroup、RadioGroup、Slider、TagField、DropZone、Form 與 EditBar）只用鍵盤就能操作，有看得見的 focus 外框與至少 44 × 44 CSS pixel 的觸控目標。
- `ds.overlays`：Dialog、AlertDialog、Sheet、Popover、Menu、Toast、Banner 與 StateView 顯示 dialog、sheet、選單、提示與狀態。浮層以 Esc 關閉，關閉後 focus 回到開啟它的元件；Toast 出現時螢幕報讀讀出它，focus 不移動。
- `ds.locale`：`@selah/ui` 的 `I18nProvider` 依語系顯示 React Aria Components 內建的文字，包括螢幕報讀的文字；`zh-Hant-TW` 顯示正體中文。
- `ds.story-language`：Storybook 工具列的語系切換元件 story 的範例文字。預設是正體中文。Board 裡的元件 story 也依工具列的語系切換。
- `ds.service`：「歌單與服事模式」的元件（SortableList、SwipePager、ZoomToolbar、ServiceChrome、ServiceProgress 與 LyricSection）顯示歌單與服事模式。SortableList 以拖曳或鍵盤調整順序，並由螢幕報讀讀出新的位置；SwipePager 以滑動或方向鍵切換項目；ServiceChrome 的控制列浮在歌詞上，在 4 秒不操作後隱藏。
- `ds.layout`：「版面」的元件 AppShell、PageBar 與 DetailLayout 組成每個畫面的外框。AppShell 在離線時顯示狀態列。DetailLayout 以 side panel 或全頁顯示一筆資料；成員修改欄位後按取消或關閉 side panel 時，它先請成員確認才放棄修改。
- `ds.manage`：「管理與回饋」的元件（ManageLayout、DataTable、CommentThread、ActivityList、StatCard 與 LibraryPicker）只用鍵盤就能操作。DataTable 在 639 px 以下以列表顯示，ManageLayout 在 1,200 px 以下把導覽收進選單，LibraryPicker 在 768 px 以下以 Sheet 顯示。
- `ds.prototype`：元件的尺寸、字級、字重、顏色、圓角與間距和原型相同。註解寫著 issue #159 的 story 讀取瀏覽器算出的數值，並和原型的數值比對。
- `ds.search-box`：SearchBox 在成員輸入文字時依類別顯示建議。1,200 px 以上時建議在搜尋欄下方，較窄時搜尋欄與建議佔滿畫面。`⌘K` 與 `Ctrl+K` 把 focus 移到搜尋欄。
- `ds.comment-shortcut`：成員在 CommentThread 的欄位按 Command 或 Control 加 Enter 送出留言。
- `ds.gridlist`：GridList 只把看得見的列放進 DOM，5,000 列時 DOM 中的列不超過 100 個。
- `ds.image`：`main` 的每個 commit 有一個只含 Storybook 靜態檔的 image `ghcr.io/saltchang/selah-storybook`，它在 port `8080` 提供與 `pnpm build` 相同的 Storybook。
- `ds.stories`：`pnpm stories` 在 Chromium 執行受影響的 story 檔並檢查 WCAG 2.2 AA，`pnpm stories:all` 執行全部的 story。
- `ds.ai`：`pnpm components` 列出元件、story 與 props，`pnpm screenshot` 取得一個 story 的截圖，兩者結束時不留下 process。
- `ds.styles`：不使用 React 與 Tailwind 的 HTML 頁面載入 `@selah/tokens` 的 `tokens.css` 與 `@selah/styles` 的 `index.css`，再寫上 class 與 `data-*` 屬性，就顯示與 story 相同的 Button。
- `ds.lint`：`pnpm lint` 擋下 `@selah/styles` 的 CSS 中寫死的顏色、長度與時間、元件中 `@selah/styles` 以外的 class、design token 以外的 class 與值、base token、元件的 `style` prop 與 CSS 檔、在 JSON 以外設定的 token，以及 client 的 `ui` 中原生的 `button`、`input`、`select`、`dialog` 與 Tailwind 的 arbitrary value。
- `ds.layers`：`pnpm lint:layers` 依[設計系統](../architecture/design-system.md)的分層表擋下跨層的匯入。

## How to get to it (user POV)

在 `frontend/apps/storybook` 執行 `pnpm build`，再開啟 `storybook-static/index.html`。Storybook 的 image 在 `main` 的 CI run 的 job summary 中，或以 `docker pull ghcr.io/saltchang/selah-storybook:main` 取得。在 repo 的根目錄執行 `pnpm lint` 與 `pnpm lint:layers`。AI 使用的指令見 [`AGENTS.md`](../../AGENTS.md#設計系統)。

## Driving it with verify-selah

Preconditions:

- 已執行 `pnpm install`，並以 `pnpm exec playwright install chromium` 安裝 Chromium。
- 這些 scenario 不需要 verify-selah 的 Launch。
- 「Storybook 的 image」需要 Docker 與 buildx。
- 修改檔案的 scenario 在結束後以 `git checkout -- <檔案>` 還原。

Scenario：

- **Storybook 與主題**：在 `frontend/apps/storybook` 執行 `pnpm build` 與 `pnpm screenshot <story id>`，以 `pnpm components` 輸出的 Button 與 design token 頁面的 story ID 各取一張截圖。Button 的 `primary`、`secondary`、`ghost`、`danger`、`icon`、`floating` 與 `chip` 七個 variant 各有淺色與深色的 story。其他的 variant 在 `button--variants` 與 `button--variants-dark`。Design token 的頁面以 Inter、Noto Sans TC 與 JetBrains Mono 顯示文字，截圖時沒有向其他 origin 發出請求。
- **範例文字的語言**：在 `frontend/apps/storybook` 執行 `pnpm build`，再執行 `pnpm exec playwright test --project=e2e languages.spec.ts`。它以正體中文與英文開啟每個元件 story，也在工具列與 Board 切換語系。全部的測試通過。從一個 story 移除 `text()`，讓兩種語言的文字相同，再重新執行 `pnpm build` 與這個測試時，它失敗並列出 story ID。
- **Storybook 的 image**：在 repo 的根目錄執行 `docker buildx build --file deploy/storybook.Dockerfile --tag selah-storybook:dev --load .`，再執行 `docker run --detach --name selah-storybook --read-only --tmpfs /tmp --publish 127.0.0.1:18081:8080 selah-storybook:dev`。以瀏覽器開啟 `http://127.0.0.1:18081/`，它顯示 Storybook，側欄有 Button、Icon 與 design token 的頁面；`/iframe.html` 與 `/index.json` 回 `200`。結束後執行 `docker rm --force selah-storybook`。
- **Token 的 alias**：把 `frontend/packages/tokens/tokens/semantic.json` 中一個 semantic token 的 alias 改指另一個 base token，再執行 `pnpm --filter @selah/tokens build`。`frontend/packages/tokens/dist/tokens.css` 的 CSS 變數與 `dist/tailwind.css` 的 `@theme` 改成新的值。
- **對比檢查**：把 `ink-faint` 的深色值改成接近 `card` 的顏色，再執行 `pnpm --filter @selah/tokens check; echo "exit $?"`。輸出有一列 `ink-faint on card (dark theme): <比值>:1, needs at least 3:1`，`exit` 後的數字是 1。還原後輸出沒有任何一列，數字是 0。
- **Lint 擋下 token 以外的值**：做下列任一項修改：在 `frontend/packages/styles/src/button.css` 寫 `color: #ff0000` 或 `font-size: 13px`；在 `frontend/packages/ui/src/Button.tsx` 的 `className` 加上 `bg-primary`；在 `frontend/apps/web/src` 的 CSS 寫 `--color-ink: #000`。再在 repo 的根目錄執行 `pnpm lint`。它失敗，並寫出檔案、行號與該值、class 或變數。在 `frontend/apps/web/src/ui` 的元件寫 `<button>`、`<input>`、`<select>` 或 `<dialog>`，或寫 class `w-[13px]` 時，`pnpm lint` 失敗，並寫出檔案、行號與該元素或 class。
- **純 HTML 頁面的 Button**：在 `frontend/apps/storybook` 執行 `pnpm build && pnpm exec playwright test visual/plain-html.spec.ts`。它開啟只載入 `tokens.css` 與 `index.css` 的 HTML 頁面，再比對頁面的 Button 與 story 的 Button 的截圖。輸出是 `11 passed`。
- **導覽與資料顯示的元件**：在 `frontend/apps/storybook` 執行 `pnpm components`。它列出 Tabs、ChipGroup、Badge、Card、GridList、Disclosure、Breadcrumbs、Highlight、Avatar、Thumbnail、Separator、SectionHeading、Kbd 與 Logo，與[設計系統](../architecture/design-system.md)元件清單的「導覽與資料顯示」一組相同。以瀏覽器開啟 `storybook-static/index.html`，再做下列檢查：
  - 開啟 `iframe.html?id=gridlist--five-thousand-rows`。DOM 中，`role="row"` 的元素不超過 100 個。按 `End` 後，focus 在第 5,000 列。
  - Highlight 的 story 以金色細底線與粗體標出符合的文字，標示的元素沒有 `role`。
  - ChipGroup 選取的 chip 有勾號與粗體。
  - 工具列的語系切到 `English` 時，Breadcrumbs 的螢幕報讀名稱是 `Breadcrumbs`。切到 `正體中文` 時，它是 `導覽列`。
- **動作與表單**：在 `frontend/apps/storybook` 執行 `systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 -p AllowedCPUs=0-1 -- pnpm stories:all`。下列 story 的 play 測試都通過：
  - 每個互動元件的 `Keyboard` story 只用鍵盤操作元件，並斷言 focus 外框看得見、觸控目標至少 44 × 44 CSS pixel。
  - Form 的 `SubmitWithErrors` 送出有錯誤的表單，每個欄位顯示自己的錯誤訊息，focus 移到第一個有錯誤的欄位，該欄位的說明包含錯誤訊息。
  - SearchBox 的 `Keyboard` 與 `NarrowKeyboard` 以方向鍵、Enter 與 Esc 操作建議。`Composing` 在組字時不要求建議。`Announcement` 讓螢幕報讀讀出建議的數量。
  - TextField 與 ComboBox 的 `EnterWhileComposing` 在組字時按 Enter，表單沒有送出，ComboBox 沒有選取項目。
  - DropZone 的 `Drop` 與 `Keyboard` 各以拖放與鍵盤選一個檔案，列表顯示該檔案，按移除後列表清空。
  - 每個表單欄位的 `Invalid` story 顯示錯誤訊息，螢幕報讀把錯誤訊息當作欄位的說明讀出。

  以 `pnpm build` 建置後開啟 `storybook-static/index.html`，在工具列把語系切到 `English`，SearchField 的清除按鈕與 NumberField 的加減按鈕的名稱是英文；切回 `正體中文` 時是正體中文。

- **浮層與回饋**：在 `frontend/apps/storybook` 執行 `pnpm exec vitest run --project storybook ../../packages/ui/src`。Dialog、AlertDialog、Sheet、Popover、Menu 與 Toast 的 `Keyboard` story 只用鍵盤開啟與關閉浮層，Toast 的 `Locale English` 與 `Locale Chinese` story 斷言區域名稱是 `2 notifications.` 與 `2 個通知。`、關閉鈕的名稱是 `Close` 與 `關閉`。全部的測試通過。再以 `pnpm screenshot toast--open` 取得截圖，Toast 顯示在畫面下方。
- **版面**：在 `frontend/apps/storybook` 執行 `pnpm components`。它列出 AppShell、PageBar 與 DetailLayout，與[設計系統](../architecture/design-system.md)元件清單的「版面」一組相同。再執行 `pnpm exec vitest run --project storybook ../../packages/ui/src/DetailLayout.stories.tsx ../../packages/ui/src/PageBar.stories.tsx`。下列 story 的 play 測試都通過：
  - DetailLayout 的 `CancelAsksFirst` 與 `ClosePanelAsksFirst` 修改標題，再按 EditBar 的取消或關閉 side panel。畫面顯示「放棄修改？」；按「繼續編輯」後標題保留修改，按「放棄」後修改消失。
  - DetailLayout 與 PageBar 的 `Keyboard` 只用鍵盤開啟 side panel、編輯並關閉它，並斷言觸控目標至少 44 × 44 CSS pixel。
  - DetailLayout 的 `ReducedMotion` 在減少動態效果時開關 side panel，side panel 的位置在每個畫格都相同。

  以 `pnpm screenshot` 取得 `detaillayout--panel` 與 `detaillayout--page` 的截圖，兩張顯示同一筆作品。`appshell--offline` 的截圖在頂端列上方顯示離線的狀態列。

- **歌單與服事模式**：在 `frontend/apps/storybook` 執行 `pnpm components`。它列出 SortableList、SwipePager、ZoomToolbar、ServiceChrome、ServiceProgress 與 LyricSection，與[設計系統](../architecture/design-system.md)元件清單的「歌單與服事模式」一組相同。再執行 `systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 -p AllowedCPUs=0-1 -- pnpm exec vitest run --project storybook ../../packages/ui/src/SortableList.stories.tsx ../../packages/ui/src/SwipePager.stories.tsx ../../packages/ui/src/ZoomToolbar.stories.tsx ../../packages/ui-domain/src`。下列 play 測試都通過：
  - SortableList 的 `Drag` 與 `Keyboard` 各把一列移到新位置，status 區域寫出 `Amazing Grace，第 3 首，共 4 首` 與 `Amazing Grace，第 2 首，共 4 首`。
  - SwipePager 的 `Swipe` 與 `Keyboard` 各切換到第 2 頁，兩者選取同一個頁面標記 `第 2 首，共 3 首`。
  - SwipePager 的 `FastSwipe` 一次捲動 1.6 頁的距離後，停在第 2 頁。
  - SwipePager 的 `PageKeys` 在 focus 所在的頁面捲到下一頁，focus 移到新的頁面。`Disabled` 捲動後回到第 1 頁。
  - ServiceChrome 的 `Keyboard` 以 Tab 依序移到頂列的按鈕、歌詞的頁面與底列的按鈕。
  - ServiceChrome 的 `ShowOnKey` 與 `ShowOnTap` 在控制列隱藏後按一個鍵或觸碰畫面，控制列的透明度回到 1。
  - SortableList 的 `English` 與 `TraditionalChinese` 斷言拖曳 Button 的名稱以 `Drag` 與 `拖曳` 開頭。

  以 `pnpm build` 建置後，以 Playwright 的 `reducedMotion: "reduce"` 開啟 ServiceChrome 的 `Default` story。控制列的 `transition-duration` 是 `0s`，SwipePager 的 `scroll-behavior` 是 `auto`。

- **管理與回饋**：在 `frontend/apps/storybook` 執行 `pnpm components`。它列出 ManageLayout、DataTable、CommentThread、ActivityList、StatCard 與 LibraryPicker，與[設計系統](../architecture/design-system.md)元件清單的「管理與回饋」一組相同。再執行 `systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 -p AllowedCPUs=0-1 -- pnpm exec vitest run --project storybook ../../packages/ui/src ../../packages/ui-domain/src`。下列 story 的 play 測試都通過：
  - DataTable 的 `Keyboard` 只用鍵盤在儲存格之間移動，並以「姓名」欄排序；欄頭的 `aria-sort` 寫出排序方向，螢幕報讀讀出 `已依據「姓名」欄遞增排序`。`English` 與 `TraditionalChinese` 斷言可排序的欄的說明是 `sortable column` 與 `可排序的欄`。
  - DataTable 的 `Narrow` 在 639 px 寬以列表顯示每一列與欄名，頁面沒有水平捲動。
  - ManageLayout 的 `Wide` 在 1,200 px 寬顯示側邊的導覽。`Narrow` 在 1,199 px 寬沒有側邊的導覽，只有「選單」按鈕；`NarrowKeyboard` 以鍵盤開啟選單中的導覽。
  - CommentThread 的 `Keyboard` 只用鍵盤送出一則留言。新留言出現在 `role="log"` 的區域的最後，螢幕報讀讀出它。`Invalid` 送出只有空白的留言時，欄位顯示錯誤訊息。
  - LibraryPicker 的 `Wide` 在 1,200 px 寬以 Dialog 顯示，`Narrow` 在 767 px 寬以 Sheet 顯示。`Disabled` 的第一個作品不能選取。`English` 與 `TraditionalChinese` 斷言搜尋欄的清除按鈕的名稱是 `Clear search` 與 `清除搜尋條件`。

  再執行 `pnpm build`，並以 `pnpm screenshot` 取得 `datatable--keyboard`、`datatable--hovered`、`librarypicker--wide` 與 `librarypicker--narrow` 的截圖。每個指令都成功，截圖顯示 story 的 play 函式留下的狀態。

- **原型的數值**：在 `frontend/apps/storybook` 執行 `systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 -p AllowedCPUs=0-1 -- pnpm stories:all`。全部的測試通過，輸出沒有 `failed`。下列 story 各檢查一個修正過的 bug：
  - Dialog 的 `OverPageBar` 斷言遮罩疊在 PageBar 的上方。
  - Breadcrumbs 的 `Default` 斷言目前頁面的 `opacity` 是 1。
  - DataTable 的 `Wide` 斷言標題靠左，而且列之間有 1 px 的分隔線。

- **分層檢查**：在 `frontend/packages/ui/src/Icon.tsx` 匯入 `@tanstack/react-router`、`@lingui/core` 或 `@selah/ui-domain`，或在 `frontend/apps/web/src/ui` 從 `react-aria-components` 匯入 `Button`，再執行 `pnpm lint:layers`。它失敗，並寫出違反的規則與檔案。
- **受影響的 story**：在 `frontend/apps/storybook` 執行 `systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 -p AllowedCPUs=0-1 -- pnpm stories`。修改 `Slider.tsx` 後，它只執行 `Slider.stories.tsx`，並在 30 秒內結束。修改 `Button.tsx` 後，它也執行匯入 Button 的元件的 story 檔。修改 `semantic.json` 後，它執行全部的 story，並在 2 分鐘內結束。一個 story 有 WCAG 2.2 AA 的違規時，它失敗並寫出該 story。

## Gotchas

- `pnpm stories` 只看沒有 commit 的修改。修改已 commit 時，它不執行任何 story 就通過，所以檢查已 commit 的修改要用 `pnpm stories:all`。
- `pnpm screenshot` 讀 `storybook-static`。沒有重新執行 `pnpm build` 時，截圖顯示舊的元件，scenario 會在元件壞掉時通過。
- 沒有 Docker 的機器不能執行「Storybook 的 image」。這時以 PR 的 `image-check` job 的「Run the Storybook image」步驟為證據，它讀取同樣的三個頁面。「Open the Board of the Storybook image」步驟以瀏覽器開啟這個 image 的 Board，但不檢查側欄。
- GridList 在 Vitest 中需要 `VIRT_ON`。少了它，React Stately 在 test 中畫出每一列，5,000 列的 story 失敗，原因與 GridList 無關。
- 「管理與回饋」的 `Wide` 與 `Narrow` story 以 globals 的 viewport 設定寬度。Storybook 的畫面、Vitest 與 `pnpm screenshot` 都依這個寬度開啟 story；直接開啟 `iframe.html` 時，story 依瀏覽器視窗的寬度顯示，所以 `Narrow` 的 story 在寬的視窗中顯示寬版。
- 機器同時執行其他重的工作時，「受影響的 story」會超過時間上限，原因與設計系統無關。
- 「動作與表單」的 play 測試以程式送出鍵盤與拖放的事件。它們通過時，真的拖放與系統的檔案選擇視窗仍可能壞掉；DropZone 的 `Keyboard` 以測試代替檔案選擇視窗選取檔案。
- ServiceChrome 的 `ShowOnKey` 與 `ShowOnTap` 先等 4 秒讓控制列隱藏。機器忙碌時，Vitest 的逾時讓它們失敗，原因與 ServiceChrome 無關。
- SwipePager 的 `Swipe` 以 `scrollBy` 代替手指滑動。它通過時，真的觸控滑動仍可能壞掉，所以在觸控裝置或 Playwright 的觸控模擬確認一次。
- DetailLayout 的 `ReducedMotion` 以替換 `window.matchMedia` 模擬減少動態效果，不改 Chromium 的設定。它通過時，以系統設定開啟減少動態效果的裝置仍可能播放動畫。
- React Aria Components 遇到 `zh-Hant-TW` 時顯示簡體中文。畫面或 story 直接使用 `react-aria-components` 的 `I18nProvider` 時，「浮層與回饋」的 `Locale Chinese` 失敗，因為關閉鈕的名稱是 `关闭`。
