# Route

成員以網址開啟 client 的每個畫面。Web client 與 Tauri App 使用同一份 route。不存在的網址顯示找不到頁面；沒有登入時，需要登入的網址顯示登入頁，登入後回到原來的畫面。

## Sub-features

- `routes.urls`：`docs/architecture/design-system.md` 的 route 表中 Phase 0 的每個網址，以及 `/works/new`、`/admin/members` 與 `/invitation`，顯示它的畫面。
- `routes.not-found`：不存在的網址顯示「找不到頁面」與回首頁的連結。Tauri App 在只有 web client 才有的網址也顯示它。
- `routes.sign-in-return`：沒有登入的人開啟需要登入的網址時，client 在同一個網址顯示登入頁；登入後顯示原來的畫面。
- `routes.admin`：管理者以外的成員開啟 `/admin/members` 時，client 前往 `/`。[membership.md](membership.md) 的 E2E 檢查它。
- `routes.new-work`：管理者與編輯者以外的成員開啟 `/works/new` 時，畫面顯示「找不到頁面」。[create-and-delete.md](create-and-delete.md) 的 E2E 檢查它。
- `routes.invitation`：Client 開啟 `/invitation#token=<token>` 後從網址移除 token。開啟沒有 token 的 `/invitation` 時，client 前往 `/`。
- `routes.sign-in-failed`：第三方登入失敗時，client 在 `/` 顯示登入頁與失敗的訊息。
- `routes.search-defaults`：網址的 search 參數不符合 schema 時，畫面以預設值顯示。
- `routes.focus`：前往另一個畫面後，focus 移到新畫面的 h1，螢幕報讀讀出它。Client 開啟時，focus 不移動。
- `routes.scroll`：按瀏覽器的上一頁時，client 回到前一個畫面與它的捲動位置，包括從 client 以外的網址回來。
- `routes.reduced-motion`：前往另一個畫面時，畫面轉場不播放動畫。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 下的任何網址，或在找不到頁面按「回首頁」。

## Driving it with verify-selah

Preconditions:

- `frontend/apps/web/dist/` 是這個 commit 建置的 web client。
- Playwright 的 Chromium 已安裝。

Scenario：

- **Route 的 E2E**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm --filter web exec playwright test --project=member routes.spec.ts`。每個測試通過：
  - 開啟 `/no-such-page` 時，畫面的 h1 是 `找不到頁面`。按「回首頁」後，網址是 `/`，h1 `首頁` 有 focus，`document.getAnimations()` 是空的。
  - 在 `/search` 捲動 600 px，開啟 `/no-such-page`，再按上一頁。畫面是作品列表，`scrollY` 是 600。
  - 開啟 `/search?page=-1&sort=%ZZ` 時，作品列表顯示第一頁的 50 件作品。
- **登入後回到原來的網址**：以沒有登入工作階段的瀏覽器開啟 `http://localhost:18080/app-sign-in#code_challenge=c&state=s`。畫面是登入頁，網址不變。以測試成員登入後，畫面是「允許 App 登入」，網址仍是 `/app-sign-in`。
- **第三方登入失敗**：以沒有登入工作階段的瀏覽器開啟 `http://localhost:18080/sign-in-failed`。畫面是登入頁與 Google 登入失敗的訊息，網址是 `/`。
- **沒有 token 的邀請網址**：以沒有登入工作階段的瀏覽器開啟 `http://localhost:18080/invitation`。畫面是登入頁，網址是 `/`。
- **找不到頁面的截圖**：執行 `pnpm --filter web exec playwright screenshot --browser chromium --lang zh-Hant-TW --wait-for-selector "main h1" http://localhost:18080/no-such-page "$EVIDENCE/not-found.png"`。截圖有 `找不到頁面` 與 `回首頁` 的連結。
- **第一頁的 JavaScript**：開啟 PR 的 CI run，讀 `image-check` job 中「Show the Lighthouse results and check the size of the first page's JavaScript」步驟的輸出。首頁載入的 JavaScript 以 gzip 壓縮後的總和不超過 200 KB，步驟通過。

## Gotchas

- 同一個 server 上重跑全部的 E2E 時，`sign-in-link.spec.ts` 的 rate limit 測試回 `429`。它與 route 無關；重新 Launch 後再跑。
- 捲動的 scenario 需要作品列表比視窗高。資料庫沒有載入 `deploy/seed.sql` 時，頁面無法捲動到 600 px，scenario 失敗。
- `routes.search-defaults` 在 `/search` 驗證不認得的參數。`/search` 沒有 `q` 時的預設值由 `frontend/apps/web/src/ui/Search.test.tsx` 檢查：畫面顯示[搜尋](search.md)的欄位、篩選列與作品列表。
- `routes.reduced-motion` 在任何設定下都成立，因為 client 還沒有轉場動畫。加入 view transition 後，這個 scenario 才區分減少動態效果的設定。
