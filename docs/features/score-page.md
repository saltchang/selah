# 樂譜頁

成員開啟一個版本的樂譜頁，切換譜種，以樂譜閱讀器翻頁與縮放 PDF 樂譜檔，並下載樂譜檔。管理者與編輯者在同一頁上傳樂譜檔。

## Sub-features

- `score-page.score-type`：樂譜頁的上方列出版本有樂譜檔的譜種。成員選擇譜種後，樂譜閱讀器顯示該譜種的 PDF 樂譜檔，網址的 `type` 記錄譜種。切換譜種不增加瀏覽紀錄。
- `score-page.turn`：成員以「上一頁」與「下一頁」按鈕、方向鍵、Page Up 與 Page Down，或水平滑動翻頁。頁面寫出目前的頁數，例如「第 2 頁，共 3 頁」。
- `score-page.zoom`：成員以兩指、滑桿、「符合寬度」與「符合頁面」縮放，最多放大到 5 倍。放大後樂譜重新繪製，所以保持清晰。樂譜閱讀器以外的畫面不縮放。
- `score-page.pan`：放大後，成員以捲動、拖曳或方向鍵平移樂譜。這時滑動與方向鍵不翻頁，按鈕、Page Up 與 Page Down 仍能翻頁。
- `score-page.download`：「樂譜檔」列表列出所選譜種的每個檔案與它的樂譜格式。下載的檔名是編號、作品標題與譜種，例如 `12 作品 五線譜.pdf`。App 以儲存對話框詢問存放的位置。
- `score-page.formats`：樂譜閱讀器只顯示 PDF。譜種只有 MusicXML 或 MIDI 的檔案時，頁面寫出「閱讀器只顯示 PDF 檔。」，並提供下載。
- `score-page.upload`：管理者與編輯者看得到「上傳樂譜檔」表單。`contributor` 與 `viewer` 看不到它，API 對他們的上傳回 `403`。格式與大小的規則見[樂譜檔](score-files.md)。
- `score-page.lyrics`：版本有[歌詞](lyrics.md)時，頁面有「只看歌詞」連結。
- `score-page.service`：樂譜閱讀器有「服事模式」按鈕，從目前的頁開始[服事模式](service-mode.md)。
- `score-page.states`：樂譜頁有載入中、讀取失敗與找不到版本的畫面。讀取失敗的畫面有「再試一次」按鈕。版本沒有樂譜檔時，頁面寫出「還沒有樂譜檔。」。
- `score-page.offline`：作品已[存到裝置](offline.md)時，成員斷網後能開啟樂譜頁、切換譜種並閱讀 PDF 樂譜檔。列表中的每個檔案寫出「下載需要連線」。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並登入，按「所有作品」，再按一件作品的標題，再按一個編號，再按「打開樂譜：<譜種>」。或開啟 `http://localhost:18080/versions/<id>/score?type=<譜種>`，譜種是 `staff`、`numbered`、`chord` 或 `lead`。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- Playwright 的 Chromium 已安裝。
- `$SELAH_PSQL` 是以 superuser 連到 `selah` 資料庫的 `psql` 指令。

`<e2e>` 是 `SELAH_URL=http://localhost:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="$SELAH_PSQL" pnpm --filter web exec playwright test --project=member`。測試自己建立作品與樂譜檔。Scenario：

- **切換譜種**：執行 `<e2e> score.spec.ts -g "switches the score type"`。測試通過：選擇「和弦譜」後，網址是 `?type=chord`，樂譜閱讀器寫出「第 1 頁，共 1 頁」。重新載入後，頁面仍顯示和弦譜。
- **縮放與平移**：執行 `<e2e> score.spec.ts -g "zooms the page"`。測試通過：以鍵盤、「符合寬度」與兩指放大後，canvas 的像素寬度等於它在螢幕上的寬度，瀏覽器的縮放比例仍是 1。捲動 60 與 90 px 後，樂譜平移相同的距離，頁數不變。
- **翻頁**：執行 `<e2e> score.spec.ts -g "turns the pages"`。測試通過：按鈕、鍵盤與滑動各換到下一頁，頁面寫出新的頁數。
- **上傳與下載 MusicXML 與 MIDI**：執行 `<e2e> score.spec.ts -g "uploads MusicXML and MIDI"`。測試通過：列表有 `MUSICXML`、`MXL` 與 `MIDI`，樂譜閱讀器不顯示它們。上傳同一種譜種的 PDF 後，樂譜閱讀器顯示 PDF。每個下載的檔名有編號、作品標題與譜種，內容與上傳的檔案相同。內容不是樂譜的 `.mid` 檔被拒絕。
- **權限角色**：執行 `<e2e> score.spec.ts -g "lets a contributor and a viewer"`。測試通過：兩種角色看得到樂譜，看不到上傳的表單，上傳的請求回 `403`。
- **載入中、錯誤、空狀態與歌詞的連結**：執行 `<e2e> score.spec.ts -g "shows that the score loads|links to the lyrics"`。兩個測試都通過。
- **三種寬度**：執行 `<e2e> score.spec.ts -g "fits the score"`。頁面在 640、768 與 1,200 px 寬沒有水平溢出。截圖在 `frontend/apps/web/test-results/`。
- **斷網後切換譜種**：執行 `<e2e> offline.spec.ts -g "switches the score type of a saved work"`。測試通過：斷網後開啟樂譜頁並選擇「和弦譜」，樂譜閱讀器顯示已存的 PDF，MusicXML 的檔案寫出「下載需要連線」。

## Gotchas

- 縮放的測試以 Chromium 的 CDP 送出兩指的觸控，不能在 WebKit 執行。在 Mac 的 Safari 以觸控板縮放時，整個頁面會縮放，這是已知的限制。
- 沒有設定 `SELAH_PSQL` 時，權限角色的測試失敗，原因不在 feature。
- 樂譜閱讀器顯示頁面後才繪製樂譜。只檢查頁數的測試會在樂譜空白時通過，所以測試也檢查 canvas。
