# TOTP 與復原碼

成員在個人設定啟用 TOTP。之後成員以密碼、登入連結或 Google 登入時，還要輸入驗證器 App 顯示的 TOTP 碼。成員無法取得 TOTP 碼時，以單次使用的復原碼代替。

## Sub-features

- `totp.enable`：成員在 `/settings` 掃描 QR code 或輸入金鑰，再輸入 TOTP 碼。碼正確時，TOTP 啟用，頁面顯示一次 10 個復原碼。碼錯誤時，TOTP 沒有啟用。
- `totp.sign-in`：成員啟用 TOTP 後，`POST /api/v1/session` 在密碼正確時回 `202`，並設定 cookie `__Host-selah_pending_sign_in`，它的 `Max-Age` 是 600。這時需要登入的 API 仍回 `401`。`POST /api/v1/session/totp` 收到正確的碼後才設定 cookie `__Host-selah_session`。登入連結、Google 與 App 的登入頁也要求 TOTP 碼。成員在輸入碼的畫面按下「回到登入」時，頁面顯示登入頁。
- `totp.once`：同一個 TOTP 碼只能使用一次。第二次使用時，API 回 `422`。
- `totp.recovery-code`：成員能以一個復原碼代替 TOTP 碼。用過的復原碼不能再使用。登入後，頁面顯示剩下的復原碼數量。成員在「TOTP 碼」欄位輸入復原碼時也一樣。
- `totp.rate-limit`：一位成員在 15 分鐘內輸入 5 次錯誤的碼後，下一次輸入回 `429` 與 `Retry-After`，即使碼正確也一樣。登入與個人設定的次數合併計算。輸入正確的碼不清除先前的錯誤次數。
- `totp.manage`：成員停用 TOTP 或重新產生復原碼時，先輸入目前的 TOTP 碼或一個復原碼。重新產生後，舊的復原碼全部失效。TOTP 已在另一個分頁改變時，頁面顯示新的狀態。工作階段已結束時，頁面顯示登入頁。
- `totp.last-mfa`：停用 TOTP 使管理者或編輯者沒有 MFA 時，見 [`mfa.last`](mfa.md)。
- `totp.create-admin`：`selah create-admin` 移除這位管理者的 TOTP 與復原碼。
- `totp.audit`：啟用 TOTP、停用 TOTP、重新產生復原碼與以復原碼登入，各在活動紀錄寫一筆。
- `totp.key`：`selah generate-key` 印出 256-bit 金鑰。沒有 `auth.totp_key` 時，`selah serve` 結束，log 寫出這個 key 與產生它的指令。資料庫只存加密的 TOTP secret 與復原碼的 hash。

## How to get to it (user POV)

成員登入後按下「個人設定」，或開啟 `http://localhost:18080/settings`，再按下「設定 TOTP」。啟用後，成員每次登入都看到「輸入 TOTP 碼」。維運者執行 `selah generate-key`，把結果設為 `auth.totp_key`。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- verify-selah 的 Launch 以 `MAILPIT_BIN` 啟動了 Mailpit。
- Playwright 的 Chromium 已安裝。

Scenario：

- **啟用、登入、復原碼、重新產生、停用與次數上限**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm e2e e2e/totp.spec.ts`。5 個測試都通過：輸入錯誤的碼後 `GET /api/v1/totp` 的 `enabled` 是 `false`；輸入正確的碼後頁面顯示 10 個復原碼；以密碼登入後，輸入碼之前讀 API 得到 `401`；用過的 TOTP 碼被拒絕；以復原碼登入後頁面寫 `剩下的復原碼：9 個`，再用一次同一個復原碼被拒絕；在「TOTP 碼」欄位輸入另一個復原碼後頁面寫 `剩下的復原碼：8 個`；重新產生後舊的復原碼被拒絕；停用後只以密碼登入；5 次錯誤的碼後，正確的碼也被拒絕；`selah create-admin` 執行後，管理者只以密碼登入。
- **以 Google 與登入連結登入也要求 TOTP 碼**：以同樣的環境變數執行 `pnpm e2e e2e/google.spec.ts e2e/sign-in-link.spec.ts`。`a member who enabled TOTP enters a code after Google` 與 `asks a member who enabled TOTP for a code after the link, also for the App` 都通過。
- **從 Tauri App 登入**：執行 [tauri-app.md](tauri-app.md) 的「在 Linux 桌面，App 的程序結束後完成登入，再登出」。系統瀏覽器要求 TOTP 碼，登入後 App 的列表有 50 筆。
- **活動紀錄**：在第一個 scenario 之後執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "SELECT action, count(*) FROM audit_event e JOIN member m ON m.id = e.member_id WHERE m.email LIKE 'e2e-totp-%' GROUP BY action ORDER BY action"`。結果有 `totp.enabled`、`totp.disabled`、`recovery_codes.regenerated` 與 `sign_in.succeeded_with_recovery_code`。
- **資料庫不存明文**：在第一個 scenario 之後執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "SELECT octet_length(sealed_secret) FROM totp" --command "SELECT DISTINCT octet_length(code_hash) FROM recovery_code"`。加密的 secret 是 61 bytes，復原碼的 hash 是 32 bytes。
- **金鑰**：執行 `target/release/selah generate-key`，它印出 64 個 hex 字元。再執行 `env -i PATH="$PATH" SELAH_DATABASE__URL=postgres://selah_app@127.0.0.1:15432/selah target/release/selah serve; echo "exit $?"`。Log 寫出 `auth.totp_key` 與 `selah generate-key`，exit code 是 1。

## Gotchas

- Server 接受前一個、目前與下一個 30 秒的 TOTP 碼，但只接受比上次使用的更新的碼。E2E 需要新的碼時最多等待約 30 秒。
- 錯誤的碼的次數存在 `selah serve` 的記憶體，以成員計算。`totp.spec.ts` 每次執行用新的 email。
- 每個 client IP 每分鐘最多 20 次密碼登入。在 1 分鐘內重跑多個 spec 時，登入可能回 `429`，原因不在 feature。
- 執行 E2E 的主機與 server 的時間相差超過 30 秒時，正確的 TOTP 碼也被拒絕。
- Server 重新啟動時換了 `auth.totp_key` 後，已啟用 TOTP 的成員不能以 TOTP 碼登入，但仍能以復原碼登入。
