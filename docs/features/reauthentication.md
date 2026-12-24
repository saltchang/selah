# 敏感操作前的重新驗證

成員做敏感操作時，如果超過 15 分鐘沒有驗證過身分，client 先請成員重新驗證。成員驗證後，client 完成原本的操作。這樣，別人拿到成員沒有登出的裝置時，不能改掉成員的登入方法。

## Sub-features

- `reauthentication.recent`：成員登入或重新驗證後的 15 分鐘內，敏感操作不要求重新驗證。
- `reauthentication.operations`：這些操作要求重新驗證：新增與移除 passkey、設定與停用 TOTP、重新產生復原碼、產生邀請的連結，以及重設成員的 MFA。
- `reauthentication.continue`：成員驗證後，client 自動完成原本的操作，成員不必重做。成員取消時，client 不執行操作。
- `reauthentication.before-code`：停用 TOTP 與重新產生復原碼時，client 先要求重新驗證，再請成員輸入 TOTP 碼。
- `reauthentication.passkey`：有 passkey 的成員能以 passkey 驗證。
- `reauthentication.password`：有密碼的成員輸入密碼。成員啟用 TOTP 時，還要輸入 TOTP 碼或復原碼。必須用 MFA 而且只有 passkey 的成員只能以 passkey 驗證。
- `reauthentication.no-method`：沒有密碼也沒有 passkey 的成員看到登出的按鈕，並重新登入。
- `reauthentication.rate-limit`：錯誤的密碼與登入的失敗次數合併計算。15 分鐘內 5 次失敗後，重新驗證與登入都回 `429`。
- `reauthentication.api`：直接呼叫敏感操作的 API 時，API 回 `403` 與 `/problems/reauthentication-required`。
- `reauthentication.app`：成員在 Tauri App 按下「在瀏覽器驗證」後，在系統瀏覽器驗證並按下「驗證並返回 App」。App 再完成原本的操作。
- `reauthentication.audit`：重新驗證在活動紀錄寫一筆 `reauthentication.succeeded` 或 `reauthentication.failed`。

## How to get to it (user POV)

成員登入超過 15 分鐘後，在 `http://localhost:18080/settings` 按下「新增 passkey」、passkey 的「移除」、「設定 TOTP」、「停用 TOTP」或「重新產生復原碼」。管理者在 `http://localhost:18080/admin/members` 按下「產生連結」或「重設 MFA」。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- verify-selah 的 Launch 以 `MAILPIT_BIN` 啟動了 Mailpit。
- Playwright 的 Chromium 已安裝。

Scenario：

- **每項敏感操作、驗證的方法、rate limit 與 dialog 的狀態**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="<psql 指令>" pnpm e2e e2e/reauthentication.spec.ts`。9 個測試都通過：
  - 登入後 15 分鐘內新增 passkey 時，頁面沒有要求重新驗證；超過 15 分鐘後，成員輸入密碼，列表就有新的 passkey。
  - 管理者以 passkey 驗證後，passkey 被移除。
  - 成員取消重新驗證時，TOTP 仍啟用；成員以 passkey 驗證並輸入 TOTP 碼後，TOTP 停用。
  - 只有密碼與 TOTP 的管理者輸入錯誤的 TOTP 碼時，dialog 寫出原因；輸入密碼與正確的碼後，頁面顯示邀請的連結，或寫出編輯者的 MFA 已重設。
  - 5 次錯誤的密碼後，dialog 寫 `嘗試太多次。請 15 分鐘後再試。`，以正確的密碼登入也得到 `429`。
  - 9 個敏感操作的 API 都回 `403` 與 `/problems/reauthentication-required`；重新驗證後，API 接受請求。
  - 在 640、768 與 1,200 px 寬，dialog 顯示載入中、錯誤、輸入密碼與沒有驗證方法的畫面。每個畫面都沒有 a11y 的違規。
- **從 Tauri App 重新驗證**：以 [tauri-app.md](tauri-app.md) 的「在 Linux 桌面，App 的程序結束後完成登入，再登出」的指令執行測試，`playwright test` 的參數加上 `--grep "sensitive operation"`。1 個測試通過：成員在 App 按下「設定 TOTP」，在系統瀏覽器輸入密碼後回到 App，App 顯示 TOTP 的金鑰。
- **活動紀錄**：在第一個 scenario 之後執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "SELECT action, count(*) FROM audit_event WHERE action LIKE 'reauthentication.%' GROUP BY action ORDER BY action"`。結果有 `reauthentication.failed` 與 `reauthentication.succeeded`。

## Gotchas

- 測試不等待 15 分鐘。它以 `SELAH_PSQL` 把 `session.authenticated_at` 改成 16 分鐘前。沒有設定 `SELAH_PSQL` 時，測試失敗，原因不在 feature。
- 每個 client IP 每分鐘最多 20 次密碼登入。在 1 分鐘內重跑多個 spec 時，登入可能回 `429`，原因不在 feature。
- 成員在 15 分鐘內輸入 5 次錯誤的密碼後，登入與重新驗證都回 `429`。`reauthentication.spec.ts` 每次執行用新的 email。
- 測試沒有設定 `SELAH_APP` 時，Playwright 跳過 Tauri App 的測試，仍回報成功。
- Android 結束 App 的程序時，App 仍完成重新驗證，但成員要再做一次原本的操作。
