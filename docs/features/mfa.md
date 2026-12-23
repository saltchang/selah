# 強制 MFA

管理者與編輯者只能以 MFA 登入：以 passkey 登入，或以其他登入方法加 TOTP 碼登入。還沒有 MFA 的管理者或編輯者登入後，先設定 passkey 或 TOTP，才能使用 selah。維運者能在開發與測試用的部署關閉這項要求。

## Sub-features

- `mfa.set-up`：沒有 passkey 也沒有啟用 TOTP 的管理者或編輯者登入後，`/settings` 以外的每個成員的網址都顯示「設定 MFA」的畫面與「登出」。`/settings` 顯示「個人設定」，它只有 passkey 與 TOTP 的設定。設定 passkey 與 TOTP 的 API 以外，需要登入的 API 回 `403` 與 `/problems/mfa-required`。設定完成後，client 顯示原本網址的頁面。
- `mfa.passkey-only`：有 passkey 但沒有啟用 TOTP 的管理者或編輯者以密碼、登入連結或 Google 登入時，server 不建立登入工作階段，登入頁請他以 passkey 登入。密碼登入的 API 回 `403` 與 `/problems/passkey-required`。
- `mfa.optional-roles`：沒有 MFA 的 `contributor` 與 `viewer` 照常登入並使用 selah。
- `mfa.last`：管理者或編輯者移除最後一個 passkey 或停用 TOTP，而且沒有另一種 MFA 時，API 回 `409` 與 `/problems/last-mfa`。頁面說明原因，並保留這種 MFA。
- `mfa.existing-session`：升級前就有登入工作階段的管理者與編輯者，在下一個請求只能設定 MFA。
- `mfa.app`：還沒有 MFA 的管理者或編輯者從 Tauri App 登入時，系統瀏覽器先顯示「設定 MFA」的畫面，設定完成後才顯示「允許 App 登入」。
- `mfa.not-required`：`auth.require_mfa` 是 `false` 時，沒有 MFA 的管理者與編輯者只用密碼就能登入。已啟用 TOTP 的成員登入時仍要輸入 TOTP 碼。Server 啟動時寫一筆 `warn` 的 log，後台的成員頁顯示這個部署沒有要求 MFA。

## How to get to it (user POV)

管理者或編輯者在 `http://localhost:18080/` 登入。維運者以設定檔的 `auth.require_mfa` 或環境變數 `SELAH_AUTH__REQUIRE_MFA` 關閉這項要求。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- 「關閉要求的部署」以外的 scenario，由 verify-selah 的 Launch 以 `SELAH_REQUIRE_MFA=true` 啟動 `selah serve`。
- Playwright 的 Chromium 已安裝。

Scenario：

- **設定 MFA、只有 passkey 的管理者、其他權限角色、最後一種 MFA 與 App 的登入頁**：執行 `SELAH_REQUIRE_MFA=true SELAH_URL=http://localhost:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="<psql 指令>" pnpm e2e`。Playwright 只執行 `mfa.spec.ts`，6 個測試都通過：
  - 編輯者登入後看到「設定 MFA」，開啟 `/search?q=0001` 也一樣，讀作品的 API 回 `403`；新增 passkey 後，頁面顯示作品，API 回 `200`。
  - 只有 passkey 的管理者以密碼登入後，頁面寫 `管理者與編輯者需要 MFA，而你的 MFA 是 passkey。請以 passkey 登入。`；以 passkey 登入後，頁面有「登出」。
  - `contributor` 與 `viewer` 登入後，列表有 50 筆。
  - 管理者停用唯一的 TOTP，或移除唯一的 passkey 時，頁面寫 `管理者與編輯者需要 MFA，所以 selah 保留你最後一種 MFA。請先設定另一種。`。
  - 編輯者從 App 的登入頁登入後先看到「設定 MFA」；啟用 TOTP 並按下「允許 App 登入」後，App 的 token 讀得到作品。
- **既有的部署**：以 `SELAH_REQUIRE_MFA=false` 執行 Launch，再建立 [README](README.md#所有-scenario-需要的狀態) 的測試成員。以同一個資料庫在 port `18081` 啟動另一個 `selah serve`，不設定 `SELAH_AUTH__REQUIRE_MFA`。執行 `curl -sS -w '\n%{http_code}\n' -H "Cookie: $(cat "$STATE/cookie")" http://localhost:18081/api/v1/music-works`。輸出有 `/problems/mfa-required` 與 `403`。
- **關閉要求的部署**：以 `SELAH_REQUIRE_MFA=false` 執行 Launch。`jq -c 'select(.level == "WARN")' "$STATE/selah.jsonl"` 輸出一筆 `auth.require_mfa is false` 開頭的 log。沒有 MFA 的管理者與編輯者以密碼登入後看到作品列表。管理者開啟 `/admin/members`，頁面寫 `這個部署沒有要求 MFA`。以同一個 server 執行 [totp.md](totp.md) 的第一個 scenario，啟用 TOTP 的成員登入時仍要輸入 TOTP 碼。

## Gotchas

- `SELAH_REQUIRE_MFA` 對 Launch 與 `pnpm e2e` 要是同一個值。Server 要求 MFA，而 `pnpm e2e` 沒有 `SELAH_REQUIRE_MFA=true` 時，其他 E2E 的管理者停在「設定 MFA」而失敗，原因不在 feature。
- Playwright 只在 Chromium 提供虛擬的 authenticator。
- `http.public_url` 的 host 是 IP 位址時，「設定 MFA」的畫面沒有新增 passkey 的按鈕，成員只能設定 TOTP。
- 每個 client IP 每分鐘最多 20 次密碼登入。1 分鐘內重跑數次時，登入可能回 `429`，原因不在 feature。
