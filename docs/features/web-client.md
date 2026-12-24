# Web client

使用者在瀏覽器開啟 selah 的網址，看到 web client 的頁面。每個畫面以設計系統的元件與 design token 顯示，深色主題跟隨 OS 的設定。selah 在每個回應加上 HTTP 安全標頭，頁面在 CSP 之下執行。

## Sub-features

- `web-client.page`：`/` 回傳 web client。訪客看到[登入頁](identity.md)，登入的成員看到[首頁](home.md)。
- `web-client.prerendered-sign-in`：沒有 session cookie 的瀏覽器開啟 `/` 或 `/app-sign-in` 時，selah 回傳預先渲染的登入頁。頁面的語系依 `Accept-Language`，登入方式依部署的設定。JavaScript 執行前，訪客就看到登入表單並可輸入；client 接手後，輸入的內容不消失。訪客在 client 接手之前送出表單時，client 接手後送出它。在 `/app-sign-in`，「以 Google 登入」在 client 接手之前停用，接手之後帶 App 的 `code_challenge` 與 `state`。
- `web-client.spa-fallback`：不存在的路徑也回傳 web client 的 `index.html`，讓前端處理路由。
- `web-client.layout`：每個畫面在 360、768 與 1,200 px 寬的視窗以 AppShell 顯示：頂端列有 Logo，登入的成員另有「登出」；頁尾有「語言」選單。畫面沒有水平捲動。
- `web-client.dark-theme`：OS 設為深色時，每個畫面以深色主題顯示，axe 沒有回報對比的違規。
- `web-client.fonts`：頁面只從 selah 的 origin 載入字型。Service worker 把字型存在 app shell，所以離線時字型仍然顯示。
- `web-client.csp`：頁面在 `docs/architecture/security.md`「HTTP 安全標頭」表的 CSP 之下載入，console 沒有 CSP 違規的訊息。
- `web-client.security-headers`：每個回應帶有「HTTP 安全標頭」表的每個標頭。
- `web-client.cache`：`/assets/` 下的檔案可長期快取，HTML 每次重新驗證，錯誤回應不快取。
- `web-client.compression`：client 接受 gzip 時，selah 以 gzip 壓縮的內容回傳 `/assets/` 下的檔案。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/`。

## Driving it with verify-selah

Preconditions:

- `frontend/apps/web/dist/` 是這個 commit 建置的 web client。
- Playwright 的 Chromium 已安裝。

Scenario：

- **開啟頁面且沒有 CSP 違規**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="<psql 指令>" pnpm e2e`，再以 `pnpm --filter web exec playwright screenshot --browser chromium --lang zh-Hant-TW --load-storage frontend/apps/web/test-results/member-session.json --wait-for-selector "main blockquote" --full-page http://localhost:18080/ "$EVIDENCE/web-client.png"` 截圖。E2E 通過，console 沒有 error 或 warning；截圖有經文、搜尋的欄位與「最近開過的版本」。
- **三種寬度與兩種主題的外觀**：執行 `pnpm e2e` 的 `e2e/appearance.spec.ts`。登入、以連結登入、第三方登入失敗、設定密碼、允許 App 登入、首頁、作品列表、作品詳情、side panel 中的作品編輯表單、新增作品、版本詳情、side panel 中的版本編輯表單、展開樂譜的作品、閱讀樂譜並存到裝置，以及打開的「語言」選單，各在 360、768 與 1,200 px 寬與淺色、深色主題下：沒有水平捲動，字型的請求都送到 selah 的 origin，axe 沒有回報違規。每個組合的截圖在 `frontend/apps/web/test-results/` 中測試的資料夾，例如 `sign-in-360-dark.png`。讀截圖：360 px 的頂端列不換行，按鈕與欄位不超出畫面。
- **離線時字型仍然顯示**：執行 `pnpm e2e` 的 `e2e/offline.spec.ts`。「opens a saved work and its PDF score file offline」通過：斷網後 `Noto Sans TC Variable` 的狀態是 `loaded`。
- **任何路徑都帶安全標頭**：對 `/`、`/health/live`、`/assets/` 下的一個檔案與 `/no-such-page` 各執行 `curl -sS -D - -o /dev/null <網址>`。每個回應都有 `content-security-policy`、`content-security-policy-report-only`、`strict-transport-security`、`x-content-type-options`、`referrer-policy`、`permissions-policy`、`cross-origin-opener-policy`、`cross-origin-resource-policy` 與 `x-frame-options`，值與「HTTP 安全標頭」表相同。
- **登入頁在 JavaScript 執行前顯示**：執行 `pnpm e2e` 的 `e2e/first-page.spec.ts`。五個 test 通過：
  - 在 `/app-sign-in#code_challenge=c1&state=s1`，JavaScript 執行前「以 Google 登入」沒有網址；client 接手後網址是 `/api/v1/sign-in/google?code_challenge=c1&state=s1`，console 沒有 error 或 warning；
  - 沒有登入的成員在 `/app-sign-in` 於 JavaScript 執行前送出 email 與密碼；client 接手後畫面是「允許 App 登入」，成員按一次就取得 App 授權碼；
  - 訪客在 JavaScript 執行前輸入 email，client 接手後 email 仍在欄位中，console 除了錯誤密碼的 401 沒有 error 或 warning；
  - `Accept-Language` 是英文時，JavaScript 執行前的登入頁是英文；
  - `Accept-Language` 是英文而 `navigator.languages` 是 `zh-TW` 時，client 保留英文的登入頁與輸入的 email。

  再執行 `curl -sS -D - -H 'Cookie: __Host-selah_session=0000000000000000000000000000000000000000000000000000000000000000' http://localhost:18080/` 與不帶 cookie 的同一指令。Cookie 的值是 64 個小寫的十六進位字元，與 session token 的格式相同。兩個回應的 `vary` 都是 `cookie, accept-language`；不帶 cookie 的 body 有 `id="sign-in-page"` 的 JSON，帶 cookie 的沒有。

- **前端路由回到 index.html**：執行 `curl -sS -D - http://localhost:18080/songs/1`。回應是 `200`，body 是 `index.html` 的內容，`cache-control` 是 `no-cache`。
- **assets 可長期快取**：從 `index.html` 找出一個 `/assets/` 的檔案，執行 `curl -sS -D - -o /dev/null http://localhost:18080/assets/<檔名>`。`cache-control` 是 `public, max-age=31536000, immutable`。
- **assets 以 gzip 回傳**：對同一個檔案執行 `curl -sS -D - -o /dev/null -H 'Accept-Encoding: gzip' http://localhost:18080/assets/<檔名>`。`content-encoding` 是 `gzip`，`content-length` 小於沒有 `Accept-Encoding` 時的值。

## Gotchas

- `frontend/apps/web/dist/` 不存在或是舊的建置時，頁面是 404 或舊內容，scenario 失敗，原因不在 feature。
- Playwright 的版本與已安裝的 Chromium 不符時，E2E 在開啟瀏覽器時就失敗。
- `frontend/apps/web/dist/sign-in/` 不存在時，例如以 `vite build` 而不是 `pnpm build` 建置，selah 對訪客的 `/` 回 404，scenario 失敗，原因不在 feature。
- Playwright 的 chrome-headless-shell 不送 `Accept-Language`，所以 selah 回傳 `zh-Hant-TW` 的登入頁。這時「`Accept-Language` 是英文」的 test 失敗，原因不在 feature。
- axe 只檢查截圖當時顯示的內容。開啟的選單或對話框中的違規，只在 scenario 打開它們時才會回報。
