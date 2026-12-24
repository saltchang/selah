# 新增與刪除作品與版本

管理者與編輯者在 `/works/new` 新增一件作品與它的第一個版本，並在[作品詳情](music-work-detail.md)新增版本。管理者在作品詳情與[版本詳情](version-detail.md)刪除作品與版本。刪除不能復原。建立作品的 API 的其他規則見[建立與修改作品](music-work-changes.md)。

## Sub-features

- `create-and-delete.work`：管理者與編輯者在作品列表按「新增作品」，填作品與第一個版本的欄位，再按「建立作品」。Client 以全頁開啟新作品的詳情。儲存失敗時，畫面寫出原因並保留輸入的值。
- `create-and-delete.same-title`：成員停止輸入標題後，畫面列出標題相同的作品，不分大小寫。許多作品的標題包含這段文字時，也列出標題相同的作品。尋找時、找不到時與無法尋找時，畫面各寫出一句說明。
- `create-and-delete.version`：管理者與編輯者在作品詳情按「新增版本」，填欄位後再按一次「新增版本」。作品詳情列出新的版本，搜尋找得到它。
- `create-and-delete.number`：成員不填編號時，server 使用最大的編號加 1。成員填沒有使用的編號時，server 使用它。另一個版本已使用該編號時，API 回 `422`，畫面在編號欄位旁寫出原因。
- `create-and-delete.delete-version`：管理者按「刪除」並在 dialog 確認後，server 刪除版本、它的歌詞、署名與樂譜檔。作品只有一個版本時，畫面沒有「刪除」按鈕，API 回 `409`。
- `create-and-delete.delete-work`：管理者按「刪除」並在 dialog 確認後，server 刪除作品、它的版本、歌詞、署名、經文出處與樂譜檔。人物與主題保留，相關的作品不再列出這件作品。
- `create-and-delete.device`：Server 刪除一件作品後，裝置上已存的作品保留。
- `create-and-delete.access`：`editor`、`contributor` 與 `viewer` 看不到「刪除」，API 對他們的刪除回 `403`。`contributor` 與 `viewer` 也看不到「新增作品」與「新增版本」，在 `/works/new` 看到「找不到頁面」，API 對他們的新增回 `403`。
- `create-and-delete.audit`：每次新增或刪除在活動紀錄寫一筆。
- `create-and-delete.idempotency`：成員在 24 小時內以同一個 `Idempotency-Key` 送出不同的內容時，API 回 `422`，錯誤的 `code` 是 `reused`。Server 每小時刪除過期的 key。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並以管理者登入，按「所有作品」，再按列表上方的「新增作品」。作品詳情的版本列表下方有「新增版本」，頂端有「刪除」。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- 資料庫有 `deploy/seed.sql` 的作品。
- Playwright 的 Chromium 已安裝。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。
- `$PG_BIN/psql` 可以以 `postgres` 連到 port `15432` 的資料庫。

以下的 `curl` 都帶 `-H "Cookie: $(cat "$STATE/cookie")"` 與 `-H 'Content-Type: application/json'`，scenario 中省略不寫。Scenario：

- **在瀏覽器新增與刪除**：執行 `SELAH_URL=http://localhost:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="<psql 指令>" pnpm --filter web exec playwright test --project=member create-and-delete.spec.ts`。測試都通過：
  - 新增作品前，畫面列出標題相同的作品；新增後，畫面是新作品的詳情，版本有自訂的編號；
  - 新增版本後，作品詳情與搜尋都列出它；
  - 刪除版本後，作品詳情與搜尋都不列出它，樂譜檔的網址回 `404`；唯一的版本沒有「刪除」按鈕；
  - 刪除作品後，相關的作品不再列出它，人物與主題仍在；
  - 三種權限角色只看到它們能做的操作；
  - 新增作品的畫面在 640、768 與 1,200 px 寬沒有水平捲動。截圖在 `frontend/apps/web/test-results/`。
- **同一個 key 送不同的內容**：對 `http://localhost:18080/api/v1/music-works` 送出兩次 `POST`，兩次都帶 `-H 'Idempotency-Key: scenario-reused-<時間>'`。Body 依序是 `{"title":"Reused A"}` 與 `{"title":"Reused B"}`。第一個回應是 `201`。第二個回應是 `422`，錯誤的 `pointer` 是 `idempotency-key`，`code` 是 `reused`。
- **活動紀錄**：以 `POST` 新增一件作品，再對 `/api/v1/music-works/<id>/versions` 送出 `{}`，然後以 `DELETE` 刪除這個版本與這件作品。執行 `SELECT action, count(*) FROM audit_event WHERE target_id IN ('<作品的 ID>', '<版本的 ID>') GROUP BY action`。`music_work.created`、`version.created`、`version.deleted` 與 `music_work.deleted` 各有 1 筆。
- **清理過期的 key**：執行 `UPDATE idempotency_key SET created_at = now() - interval '25 hours'`，再重新啟動 `selah serve`。`SELECT count(*) FROM idempotency_key` 是 `0`。

## Gotchas

- 刪除中途失敗時什麼都不改變，這點只能在 integration 測試中製造失敗來驗證，沒有 scenario。
