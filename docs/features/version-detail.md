# 版本詳情

成員開啟作品的一個版本，看它的編號、版本類型、語言、調、拍號、BPM、[歌詞](lyrics.md)、版權聲明與樂譜檔。管理者與編輯者在同一個畫面修改歌詞與其他七個欄位。從 side panel 中的[作品詳情](music-work-detail.md)開啟時，版本詳情在同一個 side panel 顯示；直接開啟網址時，它以全頁顯示。

## Sub-features

- `version-detail.panel`：在 side panel 中按作品詳情的一個編號後，side panel 顯示版本詳情，網址變成 `/versions/<id>`。瀏覽器的「上一頁」與麵包屑中作品的標題都回到作品詳情。關閉 side panel 後，client 回到開啟 side panel 的畫面，畫面保持原樣，focus 回到成員按下的連結。
- `version-detail.page`：在新的分頁開啟 `/versions/<id>` 時，client 以全頁顯示同一個版本。「返回」開啟它的作品。
- `version-detail.record`：調以音樂符號顯示，例如 API 的 `Eb` 顯示為 `E♭`。沒有值的欄位寫出「未填寫」。版權聲明的換行保留。
- `version-detail.scores`：版本詳情列出每種有樂譜檔的譜種與它的樂譜格式。「打開樂譜：<譜種>」連結開啟[樂譜頁](score-page.md)。沒有樂譜檔時，管理者與編輯者看得到開啟樂譜頁的「上傳樂譜檔」連結。
- `version-detail.credits`：「署名」區塊依署名角色列出人物，例如翻譯。管理者與編輯者在這裡加入與移除署名，見[人物與署名](people.md)。
- `version-detail.edit`：管理者與編輯者按「編輯」後，focus 移到編號欄位。他們修改七個欄位，按「儲存」後畫面顯示新的值。取消、離開與儲存失敗時的行為與作品詳情相同。
- `version-detail.validation`：編號是 1 到 2,147,483,647 的整數，調是 `C`、`Eb` 或 `F#m` 這類的寫法，拍號是 `4/4` 或 `6/8` 這類的寫法，BPM 是 20 到 400 的整數。不合法時，畫面在欄位旁顯示錯誤，並把 focus 移到第一個不合法的欄位。API 對同樣的值回 `422`。
- `version-detail.catalog-number`：另一個版本已使用新的編號時，API 回 `422`，錯誤的 `code` 是 `taken`。畫面在編號欄位旁寫出「另一個版本已使用這個編號。」，並把 focus 移到編號欄位。
- `version-detail.conflict`：其他人在編輯期間修改了版本時，API 回 `412`。表單上方寫出版本已被修改，並有「重新載入」按鈕。
- `version-detail.audit`：每次修改在活動紀錄增加一筆 `version.updated`。這次修改改變編號時，這筆紀錄有舊的編號與新的編號。
- `version-detail.states`：版本詳情有載入中、讀取失敗與找不到版本的畫面。讀取失敗的畫面有「再試一次」按鈕。沒有樂譜檔或版權聲明時，畫面寫出「還沒有樂譜檔。」或「還沒有版權聲明。」。
- `version-detail.offline`：作品已存到裝置時，成員斷網後能開啟它的版本，看全部的欄位並打開已存的 PDF 樂譜檔。成員不能修改版本：「編輯」按鈕停用，或在斷網後才開啟 client 時不顯示。頁面寫出「目前離線。連線後才能修改作品與版本。」。
- `version-detail.access`：`contributor` 與 `viewer` 看不到「編輯」按鈕。API 對他們的修改回 `403`。只有管理者看到「刪除」，見[新增與刪除](create-and-delete.md)。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並登入，按「所有作品」，再按一件作品的標題，再按一個編號。或開啟 `http://localhost:18080/versions/<id>`。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- 資料庫有 `deploy/seed.sql` 的作品。
- Playwright 的 Chromium 已安裝。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。

以下的 `curl` 都帶 `-H "Cookie: $(cat "$STATE/cookie")"`，scenario 中省略不寫。`<id>` 是 `GET /api/v1/music-works/<作品的 ID>/versions` 的一個版本的 ID。Scenario：

- **在 side panel 修改並以全頁開啟**：執行 `SELAH_URL=http://localhost:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm --filter web exec playwright test --project=member version-changes.spec.ts`。測試都通過：side panel 顯示每個欄位的新值；開啟 `/versions/<id>` 時，全頁顯示同樣的值；編號重複與兩個分頁先後儲存時，畫面顯示原因；axe 沒有回報違規。
- **斷網後開啟已存的版本**：以同一個指令執行 `offline.spec.ts`。`opens the detail of a saved work offline, without its background and without editing` 通過：斷網重新載入後，side panel 顯示已存作品的版本，沒有可用的「編輯」按鈕。
- **不合法的值**：對 `http://localhost:18080/api/v1/versions/<id>` 送出 `PATCH`，帶 `-H 'Content-Type: application/merge-patch+json'` 與 `-H 'If-Match: "<revision>"'`。Body 依序是 `{"key":"H"}`、`{"time_signature":"3/5"}`、`{"bpm":19}` 與 `{"catalog_number":0}`。每個回應都是 `422`，body 的 `type` 是 `/problems/validation`。
- **活動紀錄**：以同一個指令送出一個沒有使用的 `catalog_number`，回應是 `200`。以 `$PG_BIN/psql` 讀活動紀錄最新的一筆，它有舊的編號與新的編號。
- **權限角色**：以 `$PG_BIN/psql` 把 `curl@selah.test` 的 `role` 依序改為 `contributor` 與 `viewer`。每次送出同一個 `PATCH`，回應是 `403`。執行後把 `role` 改回 `administrator`。
- **三種寬度的外觀**：執行 `e2e/appearance.spec.ts` 中名稱含 `version` 的測試。`version` 與 `version-edit` 在 360、768 與 1,200 px 寬沒有水平捲動，axe 沒有回報違規。截圖在 `frontend/apps/web/test-results/`。

## Gotchas

- 重新載入 side panel 中的版本時，瀏覽器保留 history state，所以畫面仍是 side panel。
- 語言的選單只列出常用的語言。版本已有其他語言時，選單也列出該語言。
