# 歌詞

成員在[版本詳情](version-detail.md)與純歌詞檢視讀一個版本的歌詞，並以歌詞[搜尋](search.md)版本。管理者與編輯者在版本詳情編輯歌詞的段落。歌詞是版本的一個欄位，由依序排列的段落組成。

## Sub-features

- `lyrics.read`：版本詳情依序顯示每個段落的標籤、段落類型與文字。歌詞的 `lang` 是版本的語言。版本沒有語言時，歌詞沒有 `lang`。
- `lyrics.empty`：版本沒有歌詞時，版本詳情寫出「還沒有歌詞。」，並且不顯示「只看歌詞」連結。
- `lyrics.edit`：管理者與編輯者按「編輯」後，能以「新增段落」新增段落、修改段落類型、標籤與文字，以及刪除段落。按「儲存」後，歌詞與版本的其他欄位一起儲存。取消、離開、儲存失敗與同時編輯時的行為與[版本詳情](version-detail.md)相同。
- `lyrics.order`：歌詞有至少兩個段落時，表單有「段落的順序」列表。成員以拖曳移動段落。成員也能以鍵盤移動段落：在一列的拖曳按鈕按 Enter，以方向鍵選擇位置，再按 Enter。螢幕報讀讀出段落的新位置。
- `lyrics.validation`：標籤有 1 到 20 個字元。每個段落都有文字。歌詞最多有 50 個段落，文字合計最多 10,000 個字元。不合法時，畫面在欄位旁顯示錯誤，API 回 `422`。
- `lyrics.only`：「只看歌詞」連結開啟純歌詞檢視 `/versions/<id>/lyrics`。它只顯示作品的標題、段落的標籤、歌詞與版權聲明。成員按上方的一個標籤後，畫面捲到該段落，focus 移到該段落。
- `lyrics.states`：版本詳情與純歌詞檢視都有載入中、讀取失敗與沒有歌詞的畫面。讀取失敗的畫面有「再試一次」按鈕。
- `lyrics.search`：以歌詞中的文字搜尋時，結果列出版本與符合的歌詞片段。儲存歌詞後，下一次搜尋讀到新的歌詞。
- `lyrics.offline`：作品已存到裝置時，成員斷網後能在版本詳情與純歌詞檢視讀它的歌詞。
- `lyrics.audit`：每次儲存在活動紀錄增加一筆 `version.updated`。
- `lyrics.access`：`contributor` 與 `viewer` 能讀歌詞，看不到「編輯」按鈕。API 對他們的修改回 `403`。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並登入，按「所有作品」，再按一件作品的標題，再按一個編號。歌詞在樂譜檔的上方。按「只看歌詞」開啟純歌詞檢視，或直接開啟 `http://localhost:18080/versions/<id>/lyrics`。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- 資料庫有 `deploy/seed.sql` 的作品。每件作品的翻譯版本與編曲版本有自創的歌詞，錄音版本沒有歌詞。
- Playwright 的 Chromium 已安裝。
- `$SELAH_PSQL` 是以 superuser 連到 `selah` 資料庫的 `psql` 指令。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。

Scenario：

- **編輯、閱讀與搜尋歌詞**：執行 `SELAH_URL=http://localhost:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="$SELAH_PSQL" pnpm --filter web exec playwright test --project=member lyrics.spec.ts`。測試都通過：
  - 編輯者新增三個段落，以拖曳與鍵盤各移動一次段落，再修改一個段落並刪除一個段落。版本詳情在每次儲存後顯示新的順序與內容。
  - 純歌詞檢視只顯示歌詞。按標籤 `C` 後，副歌在畫面內，並且有 focus。
  - 以歌詞搜尋時，標題符合的作品排在歌詞符合的作品之前，片段中符合的文字有標示。修改歌詞後，新的歌詞立刻找得到版本。
  - 兩個畫面都顯示載入中、讀取失敗與沒有歌詞。
  - 兩個畫面在 640、768 與 1,200 px 寬沒有水平溢出。截圖在 `frontend/apps/web/test-results/`。
  - `contributor` 與 `viewer` 看得到歌詞，看不到「編輯」按鈕。API 對他們的 `PATCH` 回 `403`。
- **離線的歌詞**：以同一個指令執行 `offline.spec.ts`。`shows the lyrics of a saved version offline` 通過。
- **活動紀錄**：以 `curl` 對 `http://localhost:18080/api/v1/versions/<id>` 送出 `PATCH`，帶 `$STATE/cookie` 的 cookie、`-H 'Content-Type: application/merge-patch+json'`、`-H 'If-Match: "<revision>"'` 與 body `{"lyrics":[{"kind":"verse","label":"V1","text":"窗邊有光"}]}`。回應是 `200`。以 `$PG_BIN/psql` 讀活動紀錄，它比之前多一筆這個版本的 `version.updated`。
- **不合法的歌詞**：以同一個指令送出 `{"lyrics":[{"kind":"verse","label":"","text":"光"}]}` 與 `{"lyrics":null}`。每個回應都是 `422`，body 的 `type` 是 `/problems/validation`。

## Gotchas

- 歌詞的段落沒有 ID。API 以整個陣列取代歌詞，所以修改一個段落的請求也送出其他段落。
- 尾句與前奏的外觀和主歌相同。段落的名稱寫出它的段落類型。
