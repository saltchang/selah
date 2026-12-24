# 服事模式

成員在聚會中以全螢幕看一個版本的樂譜，並以鍵盤、藍牙翻頁踏板、點畫面或滑動翻頁。服事模式開啟時，裝置的螢幕保持開啟。

## Sub-features

- `service-mode.start`：成員在[樂譜頁](score-page.md)按「服事模式」後，client 以全螢幕顯示目前譜種與目前頁的樂譜。網址變成 `/versions/<id>/service?type=<譜種>&page=<頁數>`。成員停止翻頁 300 ms 後，client 更新網址的頁數。
- `service-mode.turn`：右方向鍵、Page Down 與空白鍵翻到下一頁，左方向鍵與 Page Up 翻到上一頁。點畫面的右側三分之一或向左滑動翻到下一頁，點左側三分之一或向右滑動翻到上一頁。控制列隱藏時，點控制列的位置也翻頁；控制列顯示時，點控制列不翻頁。每次翻頁最多 100 ms。
- `service-mode.controls`：控制列有「離開服事模式」、譜種、「深色主題」、頁數、「上一頁」與「下一頁」。成員 4 秒沒有操作時，控制列隱藏；成員按鍵、點畫面或移動滑鼠時，它再顯示。
- `service-mode.type`：成員切換譜種後，服事模式顯示該譜種的第 1 頁，並留在全螢幕。版本只有一種譜種時，控制列沒有譜種的選單。
- `service-mode.dark`：「深色主題」切換背景與控制列的顏色，樂譜保持白底。離開服事模式後，client 恢復作業系統的主題。
- `service-mode.leave`：成員按 Esc 或「離開服事模式」後，client 離開全螢幕並回到樂譜頁，譜種與頁數不變。
- `service-mode.screen-on`：服事模式開啟時，螢幕保持開啟。離開後，螢幕依裝置的設定關閉。
- `service-mode.no-full-screen`：瀏覽器不支援 Fullscreen API 時，例如 iPhone 的 Safari，服事模式佔滿瀏覽器的視窗。直接開啟服事模式的網址時也一樣。
- `service-mode.save`：裝置還沒有這件作品時，client 在服事模式開始時把它[存到裝置](offline.md)。儲存失敗時，服事模式仍顯示樂譜，並寫出「「<標題>」無法離線使用。」。
- `service-mode.offline`：作品已存到裝置時，成員斷網後能開始服事模式，樂譜在 2 秒內顯示。
- `service-mode.states`：服事模式有載入中、讀取失敗、找不到版本與沒有樂譜檔的畫面。讀取失敗的畫面有「再試一次」按鈕。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並登入，開啟一個版本的[樂譜頁](score-page.md)，再按「服事模式」。或開啟 `http://localhost:18080/versions/<id>/service`。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- Playwright 的 Chromium 已安裝。
- 實機的 scenario 需要一台裝置，它的螢幕會在閒置後自動關閉。

`<e2e>` 是 `SELAH_URL=http://localhost:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm --filter web exec playwright test --project=member`。`<speed>` 是同一個指令，但以 `--project=speed --no-deps --output=test-results/speed` 取代 `--project=member`。它使用 `<e2e>` 保存的登入工作階段，所以先執行一次 `<e2e>`。Playwright 開始時清空輸出的目錄，所以 `<speed>` 使用它自己的目錄。測試自己建立作品與樂譜檔。Scenario：

- **只用鍵盤**：執行 `<e2e> service-mode.spec.ts -g "with the keyboard only"`。測試通過：以 Tab 與 Enter 開始服事模式後，頁面在全螢幕。五個翻頁的按鍵各翻一頁。切換深色與譜種後，頁面仍在全螢幕。按 Esc 後，樂譜頁顯示離開時的頁數。
- **點畫面與滑動**：執行 `<e2e> service-mode.spec.ts -g "with a tap"`。測試通過：點右側、點左側、向左滑動與向右滑動各翻一頁。控制列隱藏後，以觸控點畫面下緣的右側與左側，各翻一頁。
- **翻頁的時間**：執行 `<speed> -g "within 100 ms"`。測試連續翻 5 頁，每次都不超過 100 ms。
- **沒有 Fullscreen API 的瀏覽器**：執行 `<e2e> service-mode.spec.ts -g "without the Fullscreen API"`。測試通過：服事模式佔滿視窗，頁面不能捲動。
- **存到裝置與儲存失敗**：執行 `<e2e> service-mode.spec.ts -g "saves the work|cannot store"`。兩個測試都通過。
- **斷網後開始服事模式**：執行 `<e2e> offline.spec.ts -g "within 2 seconds"` 與 `<speed> -g "within 2 seconds"`。兩個測試都通過：從樂譜頁開始服事模式，以及斷網時重新載入服事模式的網址，都在 2 秒內顯示樂譜。
- **載入中、錯誤、空狀態與三種寬度**：執行 `<e2e> service-mode.spec.ts -g "shows that service mode loads|fits service mode"`。四個測試都通過。640、768 與 1,200 px 寬的截圖在 `frontend/apps/web/test-results/`。
- **螢幕保持開啟（實機）**：把裝置的螢幕自動關閉設為 30 秒。開始服事模式，60 秒不碰裝置。螢幕保持開啟。離開服事模式，再等 60 秒。螢幕關閉。

## Gotchas

- 編輯者以大小相同的新檔取代 PDF 樂譜檔時，已存這件作品的裝置在服事模式仍顯示舊檔。裝置只比較檔案的 ID 與大小。樂譜頁顯示新檔。
- 按過控制列的按鈕後，focus 留在該按鈕，空白鍵會再按它一次，不翻頁。方向鍵、Page Up 與 Page Down 仍翻頁。
- `<e2e> service-mode.spec.ts -g "keeps the screen on"` 只檢查瀏覽器的 wake lock，沒有等螢幕關閉。它通過時，實機的螢幕仍可能關閉。
- 裝置的「保持清醒」開啟時，螢幕在離開服事模式後也不關閉，原因不在 feature。
- 裝置在省電模式或電量低時，作業系統可以拒絕讓螢幕保持開啟。
- 機器忙碌時，`speed` 的測試可能超過 100 ms 或 2 秒，原因不在 feature。在閒置的機器重跑。
- Headless Chromium 在全螢幕不以觸控捲動頁面，所以滑動的測試在視窗中執行服事模式。全螢幕的滑動要在實機檢查。
- 滑動的測試以 Chromium 的 CDP 送出觸控，不能在 WebKit 執行。
