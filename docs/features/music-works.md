# 作品列表

登入的成員在[首頁](home.md)按「所有作品」，看到曲庫中的作品，一次一頁。每頁最多 50 筆作品，成員按「載入更多」讀下一頁。成員可以把介面語系切到 English。

## Sub-features

- `music-works.first-page`：列表頁依作品建立的順序顯示前 50 筆作品，每筆寫出標題與版本數。標題是開啟[作品詳情](music-work-detail.md)的連結。
- `music-works.next-page`：還有下一頁時，頁面有「載入更多」按鈕；按下後在列表後面接上下一頁，最後一頁沒有這個按鈕。
- `music-works.search`：列表的上方有[搜尋](search.md)的欄位。
- `music-works.locale`：頁尾的「語言」選單切換介面語系，不重新載入頁面；`html` 的 `lang` 跟著改變。瀏覽器語言沒有 selah 支援的語系時，介面用 `zh-Hant-TW`。介面略過瀏覽器語言中無效的語言標籤，例如 CI 的 Linux 桌面上 WebKitGTK 給的標籤。
- `music-works.a11y`：列表頁沒有 WCAG 2.2 AA 的違規。
- `music-works.api`：`GET /api/v1/music-works` 回傳一頁作品與 `next_cursor`；query 參數不合法時回 `422` 與 `application/problem+json`；沒有登入工作階段時回 `401`（[密碼登入](identity.md)）。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並登入，再按「所有作品」。或開啟 `http://localhost:18080/search`。API 的使用者對 `http://localhost:18080/api/v1/music-works` 發 `GET` 請求。

## Driving it with verify-selah

Preconditions:

- 資料庫有 `deploy/seed.sql` 的 5,000 筆作品，每筆 4 個版本。
- `frontend/apps/web/dist/` 是這個 commit 建置的 web client。
- Playwright 的 Chromium 已安裝。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。

Scenario：

- **讀第一頁並載入下一頁、切換語系、a11y 掃描**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="<psql 指令>" pnpm e2e`。每個測試都通過：列表頁先有 50 筆，第一筆含 `Music work 0001 · 4 個版本`；按「載入更多」後有 100 筆，最後一筆含 `Music work 0100 · 4 個版本`；在首頁選 English 後 h1 是 `Home`，`html` 的 `lang` 是 `en`；axe 沒有回報違規。
- **英文介面的畫面**：執行 `pnpm --filter web exec playwright screenshot --browser chromium --lang en-US --load-storage frontend/apps/web/test-results/member-session.json --wait-for-selector "main li" http://localhost:18080/search "$EVIDENCE/music-works-en.png"`。截圖的 h1 是 `Search`，列表的標題是 `Music works`，列表的每筆寫成 `Music work 0001 · 4 versions`，後面接著 `Scores of “Music work 0001”` 按鈕。
- **API 的分頁**：執行 `curl -sS -H "Cookie: $(cat "$STATE/cookie")" "http://localhost:18080/api/v1/music-works?limit=2"`，再以回應的 `next_cursor` 執行 `curl -sS -H "Cookie: $(cat "$STATE/cookie")" "http://localhost:18080/api/v1/music-works?limit=2&cursor=<next_cursor>"`。第一個回應的 `items` 是 `Music work 0001` 與 `Music work 0002`；第二個是 `Music work 0003` 與 `Music work 0004`。每筆的 `version_count` 是 `4`。
- **不合法的 query 參數**：執行 `curl -sS -D - -H "Cookie: $(cat "$STATE/cookie")" "http://localhost:18080/api/v1/music-works?limit=0"`。回應是 `422`，`content-type` 是 `application/problem+json`，body 的 `type` 是 `/problems/validation`，`errors` 有 `pointer` 為 `/limit` 的一項。

## Gotchas

- 資料庫沒有載入 `deploy/seed.sql`，或載入了兩次時，筆數與標題不同，E2E 與 API 的 scenario 失敗，原因不在 feature。
- 沒有 `$STATE/cookie`，或它的登入工作階段已結束時，API 的 scenario 回 `401`。英文介面的截圖在 `pnpm e2e` 之前執行時沒有 `member-session.json`，截到的是登入頁。
- 截圖沒有等 `main li` 時，截到的是「正在載入作品…」，看不出列表是否正確。
- Playwright 的設定以 `zh-Hant-TW` 開瀏覽器。改掉這個設定時，E2E 讀到英文訊息而失敗。
