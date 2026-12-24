# 首頁

登入的成員開啟 selah，看到當天的經文、搜尋的欄位，以及他在任何一台裝置最近開過的版本。Server 為每位成員保留最新的 20 筆，只有該成員讀得到。

## Sub-features

- `home.search`：首頁有[搜尋](search.md)的欄位。「所有作品」連結開啟[作品列表](music-works.md)。
- `home.recent`：「最近開過的版本」由新到舊列出成員在[版本詳情](version-detail.md)或[樂譜頁](score-page.md)開啟的版本。同一個版本只出現一次。每一筆寫出作品的標題、編號、版本類型與調。
- `home.open`：成員按一筆的標題後，client 開啟該版本的版本詳情。
- `home.devices`：成員在每一台裝置看到同一份列表。
- `home.limit`：成員開啟第 21 個版本時，server 刪除最舊的一筆。
- `home.deleted-version`：管理者刪除一個版本後，它不再出現在任何成員的列表。
- `home.private`：API 只回傳登入的成員自己的列表。管理者也讀不到其他成員的列表。
- `home.record-fails`：記錄的請求失敗時，版本詳情與樂譜頁照常顯示。
- `home.states`：最近開過的版本有載入中、讀取失敗與沒有資料的畫面。讀取失敗的畫面有「再試一次」按鈕。
- `home.offline`：斷網時，首頁列出上次連線時取得的列表。沒有[存到裝置](offline.md)的版本標示「需要連線」，搜尋的欄位停用。Client 顯示登入頁時，或成員登入時，client 從裝置刪除這份列表，所以下一位成員看不到它。
- `home.verse`：經文來自 client 打包的和合本，每天輪替。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並登入，或在 App 登入。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- 資料庫有 `deploy/seed.sql` 的作品。
- Playwright 的 Chromium 已安裝。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。

`<e2e>` 是 `SELAH_URL=http://localhost:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm --filter web exec playwright test --project=member recent-versions.spec.ts`。每個測試建立自己的成員、作品與版本。Scenario：

- **兩台裝置的列表**：執行 `<e2e> -g "on every device"`。測試通過：首頁由新到舊列出三個開過的版本，重複開啟的版本只出現一次；同一位成員在另一個瀏覽器登入後看到同樣的三筆；按一筆後，side panel 顯示它的版本詳情；axe 沒有回報違規。
- **20 筆、刪除與其他成員**：執行 `<e2e> -g "keeps the last 20"`。測試通過：開啟 21 個版本後列表有最新的 20 筆；刪除最新的版本後它不在列表；另一位管理者的 `GET /api/v1/recent-versions` 沒有這些版本。
- **記錄失敗**：執行 `<e2e> -g "when the record fails"`。測試通過：記錄的請求回 `500` 時，版本詳情與樂譜頁顯示標題，沒有錯誤訊息。
- **載入中、錯誤與沒有資料**：執行 `<e2e> -g "after a retry"`。測試通過：畫面依序是「正在載入最近開過的版本…」、伺服器錯誤的訊息，以及按「再試一次」後的「還沒有開過版本」。
- **斷網與下一位成員**：執行 `<e2e> -g "next member of the device"`。測試通過：斷網重新載入後，列表與連線時相同，只有沒有存到裝置的版本標示「需要連線」，搜尋的欄位停用；登出再以另一位成員登入後斷網，首頁沒有前一位成員的版本；前一位成員的登入工作階段過期後，另一位成員登入再斷網，結果相同。
- **列表載入時不推動畫面**：執行 `<e2e> -g "moves nothing"`。測試通過：畫面是 412 × 823 px，列表有 20 筆時，layout shift 的總和最多 0.1。
- **三種寬度**：執行 `<e2e> -g "fits the home page"`。首頁在 640、768 與 1,200 px 寬沒有水平捲動。截圖在 `frontend/apps/web/test-results/`。
- **API**：對 `http://localhost:18080/api/v1/recent-versions/<id>` 送出 `PUT`，帶 `-H "Cookie: $(cat "$STATE/cookie")"`，`<id>` 是一個版本的 ID。回應是 `204`。`GET /api/v1/recent-versions` 的 `items` 第一筆是這個版本。`<id>` 是不存在的 UUID 時，`PUT` 回 `404`。

## Gotchas

- Server 從同一個 IP 每分鐘接受的登入次數有上限。連續執行全部的測試時，測試等到上限解除才登入，所以需要較長的時間。
- 沒有 `$STATE/cookie`，或它的登入工作階段已結束時，API 的 scenario 回 `401`。
