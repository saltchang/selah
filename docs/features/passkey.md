# Passkey

成員在個人設定登錄 passkey，之後以裝置的指紋、臉部或 PIN 登入。成員登入時不輸入 email、密碼與 TOTP 碼。

## Sub-features

- `passkey.register`：成員在 `/settings` 按下「新增 passkey」並輸入名稱，再以裝置驗證。頁面列出 passkey 的名稱、建立時間與最後使用的時間。裝置已有這位成員的 passkey 時，頁面寫出原因。
- `passkey.sign-in`：成員在登入頁按下「以 passkey 登入」。Server 接受裝置的回應時，設定 cookie `__Host-selah_session`。成員啟用 TOTP 時，server 也不要求 TOTP 碼。
- `passkey.user-verification`：裝置沒有驗證成員時，`POST /api/v1/session/passkey` 回 `401`。
- `passkey.once`：同一個回應只能使用一次。第二次使用時，`POST /api/v1/session/passkey` 回 `401`。
- `passkey.remove`：成員移除一個 passkey 後，不能再以它登入。成員的其他 passkey 仍能登入。
- `passkey.last-sign-in`：成員沒有其他登入方法時，`DELETE /api/v1/passkeys/{id}` 回 `409`，頁面說明原因，並保留這個 passkey。
- `passkey.app`：成員從 Tauri App 開始登入，在系統瀏覽器以 passkey 登入。Tauri App 的個人設定列出與移除 passkey，並請成員在瀏覽器新增 passkey。
- `passkey.create-admin`：`selah create-admin` 移除這位管理者的 passkey。
- `passkey.audit`：登錄與移除 passkey 各在活動紀錄寫一筆。
- `passkey.not-offered`：`http.public_url` 沒有設定，或它的 host 是 IP 位址時，`GET /api/v1/sign-in-methods` 的 `passkey` 是 `false`，登入頁沒有「以 passkey 登入」，passkey 的 API 回 `404`。

## How to get to it (user POV)

成員登入後按下「個人設定」，或開啟 `http://localhost:18080/settings`，再按下「新增 passkey」。登出後，成員在登入頁按下「以 passkey 登入」。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- verify-selah 的 Launch 以 `MAILPIT_BIN` 啟動了 Mailpit。
- Playwright 的 Chromium 已安裝。
- `SELAH_PSQL` 是以 superuser 連到 Launch 的 PostgreSQL 的 `psql` 指令，見 [offline.md](offline.md#driving-it-with-verify-selah)。

Scenario：

- **登錄、登入、移除、拒絕的回應與 `selah create-admin`**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="<psql 指令>" pnpm e2e e2e/passkey.spec.ts`。6 個測試都通過：啟用 TOTP 的成員只按「以 passkey 登入」就登入；移除第一個 passkey 後，第二個能登入，第一個被拒絕；裝置沒有驗證成員時，回應是 `401`；重送同一個回應時，回應是 `401`；從 App 的登入頁以 passkey 登入並允許後，App 的 token 讀得到作品；`selah create-admin` 執行後，管理者的 passkey 被拒絕。
- **從 Tauri App 登入**：以 [tauri-app.md](tauri-app.md) 的「在 Linux 桌面，App 的程序結束後完成登入，再登出」的指令執行測試，並做下列修改。`SELAH_APP_SERVER` 用 `http://localhost:18080`，與 `SELAH_URL` 相同。`export` 加上 `XDG_DATA_HOME="$STATE/app-data"` 與 `XDG_CONFIG_HOME="$STATE/app-config"`。`playwright test` 的參數加上 `--grep "with a passkey"`。`tauri-app.spec.ts` 的 1 個測試通過：App 在系統瀏覽器開啟登入頁，成員以 passkey 登入並允許後，App 的列表有 50 筆。
- **資料庫只存公鑰、credential ID 與使用次數**：在第一個 scenario 之後執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "SELECT column_name FROM information_schema.columns WHERE table_name = 'passkey' ORDER BY ordinal_position" --command "SELECT octet_length(credential_id), public_key, uses FROM passkey LIMIT 1"`。`passkey` 的資料行是 `id`、`member_id`、`credential_id`、`public_key`、`uses`、`name`、`created_at` 與 `last_used_at`。`public_key` 只有演算法與公鑰的座標，沒有私鑰。
- **活動紀錄**：在第一個 scenario 之後執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "SELECT action, count(*) FROM audit_event WHERE action LIKE 'passkey.%' GROUP BY action ORDER BY action"`。結果有 `passkey.registered` 與 `passkey.removed`。
- **保留唯一的登入方法**：依下列步驟執行：
  1. 以 verify-selah 的「Run `selah serve` with other configuration」在 port `18081` 啟動 `selah serve`。`SELAH_HTTP__PUBLIC_URL` 用 `http://localhost:18081`，`SELAH_DATABASE__URL` 用 `postgres://selah_app@127.0.0.1:15432/selah`，`SELAH_WEB__DIR` 用 `frontend/apps/web/dist`。不設定 SMTP 與 Google。
  2. 成員在 `http://localhost:18081/settings` 登錄一個 passkey。
  3. 執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "UPDATE member SET password_hash = NULL WHERE email = '<成員的 email>'"`。
  4. 成員移除這個 passkey。頁面寫 `這個 passkey 是你唯一的登入方法，所以 selah 保留它。請先新增另一個 passkey。`，列表仍有這個 passkey。
- **沒有網域的部署**：以同樣的方式啟動 `selah serve`，但 `SELAH_HTTP__PUBLIC_URL` 用 `http://127.0.0.1:18081`。Log 有 `the host of http.public_url is not a domain; members have no passkeys`。`curl -sS http://127.0.0.1:18081/api/v1/sign-in-methods` 回 `{"sign_in_link":false,"passkey":false}`。`curl -sS -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.1:18081/api/v1/sign-in/passkey` 輸出 `404`。登入頁沒有「以 passkey 登入」。

## Gotchas

- Playwright 只在 Chromium 提供虛擬的 authenticator。
- 在 `http://127.0.0.1:18080` 開啟 web client 時，瀏覽器拒絕 passkey 的操作，因為 passkey 屬於 `localhost`。頁面寫 `Passkey 只能在維運者為 selah 設定的網址使用。請以該網址開啟 selah。`。
- `XDG_CONFIG_HOME` 的資料夾已有 App 記住的 server 網址時，App 不顯示「連線到教會的 selah」，`tauri-app.spec.ts` 因此逾時，原因不在 feature。
- 每個 client IP 每分鐘最多開始 20 次 passkey 登入。在 1 分鐘內重跑多次 `passkey.spec.ts` 時，登入可能回 `429`，原因不在 feature。
- 登錄與登入的 challenge 在 5 分鐘後失效。超過 5 分鐘才完成裝置的驗證時，server 拒絕回應。
- 成員有密碼、部署有 SMTP 設定，或成員已連結 Google 帳號時，server 允許移除最後一個 passkey。
- `SELAH_APP_SERVER` 與 `SELAH_URL` 不同時，`tauri-app.spec.ts` 跳過 passkey 的測試，Playwright 仍回報成功。CI 的這兩個網址不同。
