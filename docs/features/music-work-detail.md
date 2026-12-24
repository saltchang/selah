# 作品詳情

成員開啟一件作品，看它的標題、副標題、年份、背景說明、詮釋說明與每個版本的編號。成員按編號開啟[版本詳情](version-detail.md)。版本之後是[主題、經文出處與相關的作品](work-links.md)。管理者與編輯者在同一個畫面修改這五個欄位。從作品列表開啟時，作品詳情在 side panel 顯示；直接開啟網址時，它以全頁顯示。

## Sub-features

- `music-work-detail.panel`：在作品列表按作品的標題後，side panel 在列表上方顯示作品詳情，網址變成 `/works/<id>`。Focus 移到 side panel，所以 Escape 可以關閉它。關閉 side panel 後，focus 回到作品的標題，列表保持原樣。以瀏覽器的「下一頁」重新開啟 side panel 時，focus 同樣移到 side panel。
- `music-work-detail.page`：在新的分頁開啟 `/works/<id>` 時，client 以全頁顯示同一件作品。
- `music-work-detail.record`：作品沒有副標題或年份時，畫面不顯示該欄位。沒有背景說明或詮釋說明時，畫面寫出「還沒有背景說明。」或「還沒有詮釋說明。」。背景說明與詮釋說明中的 HTML 標籤顯示為文字，段落保留。
- `music-work-detail.versions`：版本依版本類型分成「語言版本」與「編曲版本」兩組，每組寫出版本數。翻譯版本屬於語言版本，編曲版本與錄音版本屬於編曲版本。沒有版本的組不顯示。每個版本寫出編號、版本類型、語言與調，沒有值的語言或調不顯示。
- `music-work-detail.edit`：管理者與編輯者按「編輯」後，focus 移到標題欄位。他們修改五個欄位，按「儲存」後畫面顯示新的值。修改後按「取消」、關閉 side panel 或離開網址時，畫面先請成員確認才放棄修改。儲存期間畫面寫出「正在儲存…」，欄位唯讀，「取消」與關閉按鈕停用；這時離開網址，client 等儲存成功後才離開。儲存失敗時，表單上方寫出原因，focus 移到這個原因，成員輸入的值保留。
- `music-work-detail.validation`：標題是 1 到 200 個字元，副標題最多 200 個字元，年份是 1 到 9999 的整數，背景說明與詮釋說明各最多 10,000 個字元。不合法時，畫面在欄位旁顯示錯誤，並把 focus 移到第一個不合法的欄位。API 對同樣的值回 `422`。
- `music-work-detail.conflict`：其他人在編輯期間修改了作品時，儲存失敗。表單上方寫出作品已被修改，並有「重新載入」按鈕。「重新載入」顯示最新的內容。讀不到最新的內容時，畫面在原本的內容上方寫出原因，並有「再試一次」按鈕。
- `music-work-detail.credits`：「署名」區塊依署名角色列出人物。管理者與編輯者在這裡加入與移除署名，見[人物與署名](people.md)。
- `music-work-detail.states`：作品詳情有載入中、讀取失敗與找不到作品的畫面。讀取失敗的畫面有「再試一次」按鈕。只有版本讀取失敗時，版本區塊顯示原因與「再試一次」按鈕。
- `music-work-detail.offline`：裝置斷網時，「編輯」按鈕停用。作品只存在裝置上時，畫面顯示標題與版本，並寫出背景說明、詮釋說明、署名、主題、經文出處與相關的作品需要連線。成員從列表的「已存到裝置」開啟它。恢復連線後，畫面顯示全部欄位，管理者與編輯者可以按「編輯」；斷網時才開啟 client 的情況也一樣。Side panel 保持開啟。
- `music-work-detail.access`：`contributor` 與 `viewer` 看不到「編輯」按鈕，也看不到「新增作品」與「新增版本」。只有管理者看到「刪除」。見[新增與刪除](create-and-delete.md)。Client 以 `GET /api/v1/me` 讀權限角色，讀到之前不顯示這些操作。較舊的 server 沒有這個 operation 而回 `404` 時，client 顯示這些操作，由 API 拒絕權限角色不允許的修改。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並登入，按「所有作品」，再按一件作品的標題，或開啟 `http://localhost:18080/works/<id>`。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- 資料庫有 `deploy/seed.sql` 的作品。
- Playwright 的 Chromium 已安裝。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。

以下的 `curl` 都帶 `-H "Cookie: $(cat "$STATE/cookie")"`，scenario 中省略不寫。`<id>` 是 `GET /api/v1/music-works?limit=1` 的作品的 ID。Scenario：

- **在 side panel 修改並以全頁開啟**：執行 `SELAH_URL=http://localhost:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm --filter web exec playwright test --project=member music-work-changes.spec.ts`。`changes the details of a music work in the side panel` 通過：side panel 顯示新的副標題與年份，並把 `<b>First</b>` 顯示為文字；開啟 `/works/<id>` 時，全頁顯示新的標題；axe 沒有回報違規。
- **斷網後開啟已存的作品**：執行 `SELAH_URL=http://localhost:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm --filter web exec playwright test --project=member offline.spec.ts`。`opens the detail of a saved work offline, without its background and without editing` 通過：畫面寫出「背景說明需要連線。」與「詮釋說明需要連線。」，沒有可用的「編輯」按鈕；恢復連線後不重新載入頁面，「編輯」按鈕可用。
- **不合法的值**：對 `http://localhost:18080/api/v1/music-works/<id>` 送出 `PATCH`，帶 `-H 'Content-Type: application/merge-patch+json'` 與 `-H 'If-Match: "<revision>"'`。Body 依序是 `{"year":0}`、`{"year":10000}` 與 201 個字元的 `subtitle`。每個回應都是 `422`，body 的 `type` 是 `/problems/validation`。
- **清空欄位**：以同一個指令送出 `{"subtitle":null,"year":null}`。回應是 `200`，body 的 `subtitle` 與 `year` 是 `null`。
- **權限角色**：以 `$PG_BIN/psql` 把 `curl@selah.test` 的 `role` 依序改為 `contributor` 與 `viewer`。每次執行 `curl -sS http://localhost:18080/api/v1/me`，回應的 `role` 是同一個值。同一個 `PATCH` 回 `403`。執行後把 `role` 改回 `administrator`。
- **三種寬度的外觀**：執行 `e2e/appearance.spec.ts` 中名稱含 `music-work` 的測試。`music-work` 與 `music-work-edit` 在 360、768 與 1,200 px 寬沒有水平捲動，axe 沒有回報違規。截圖在 `frontend/apps/web/test-results/`。

## Gotchas

- 重新載入從列表開啟的作品時，瀏覽器保留 history state，所以畫面仍是 side panel。
- 斷網時作品仍在 TanStack Query 的 cache 中，畫面就顯示全部欄位。重新載入後才會看到需要連線的訊息。
