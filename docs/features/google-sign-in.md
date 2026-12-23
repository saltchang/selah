# Google 登入

成員以 Google 帳號登入。Google 帳號的 email 必須和一位成員，或一筆 `pending` 的邀請的 email 相同。有邀請時，selah 建立成員。維運者沒有設定 Google 時，登入頁不顯示「以 Google 登入」。

## Sub-features

- `google.providers`：`GET /api/v1/sign-in-providers` 列出有設定的 provider。設定了 `auth.google` 時回 `{"items":["google"]}`，否則回 `{"items":[]}`。登入頁只在列表有 `google` 時顯示「以 Google 登入」。
- `google.start`：`GET /api/v1/sign-in/google` 建立 10 分鐘後失效的登入嘗試，設定 cookie `__Host-selah_sign_in`，再以 `303` 把瀏覽器導向 Google，網址帶 `state`、`nonce` 與 PKCE 的 `code_challenge`。
- `google.callback`：`GET /api/v1/sign-in/google/callback` 是 GET，所以通過跨站請求檢查。它結束這個瀏覽器的登入嘗試，檢查 `state` 與 ID token 的簽章、issuer、audience、期限與 nonce。成功時設定 `__Host-selah_session` 並導向 `/`；失敗時導向 `/sign-in-failed`，web client 顯示失敗的原因與密碼登入。
- `google.link`：第一次登入時，Google 對帳號的 email 有權威，server 才把 Google 帳號連到 email 相同的成員，並在活動紀錄寫 `external_identity.linked`。Google 有權威的 email 以 `@gmail.com` 結尾，或 `email_verified` 是 true 而且 ID token 有 `hd`。Google 對 email 沒有權威時，即使 `email_verified` 是 true，server 也不連結，登入失敗，web client 顯示失敗的原因與密碼登入。之後以 Google 的 subject 找到同一位成員，DB 中只有一筆登入身分。
- `google.invitation`：Google 帳號沒有對應的成員，而 Google 有權威的 email 有一筆 `pending` 的邀請時，server 接受這筆邀請。它以邀請的 email 與權限角色建立 `active` 的成員，姓名取自 Google 帳號，並連結這個 Google 帳號。這個人不必開啟邀請的連結。接受邀請頁在有設定 Google 時顯示「以 Google 登入」，在 Tauri App 中不顯示。
- `google.recovery`：維運者以 `selah create-admin` 復原一位管理者時，server 移除這位管理者已連結的 Google 帳號。之後 Google 對 email 沒有權威的帳號不能以這個帳號登入。
- `google.app`：沒有登入的成員在 Tauri App 開啟的 `/app-sign-in` 頁看到登入方式。成員按下「以 Google 登入」時，`GET /api/v1/sign-in/google` 收下 App 的 `code_challenge` 與 `state`，存在 cookie `__Host-selah_app_sign_in` 10 分鐘。登入成功後，callback 把瀏覽器導向 `/app-sign-in`，頁面直接顯示「允許 App 登入」。
- `google.rate-limit`：同一個 client IP 在 1 分鐘內第 21 次請求 `GET /api/v1/sign-in/google` 時，server 回 `429` 與 `Retry-After`，不建立登入嘗試。
- `google.config`：`auth.google.client_id` 與 `auth.google.client_secret` 開啟 Google 登入，`client_secret` 可用 `SELAH_AUTH__GOOGLE__CLIENT_SECRET_FILE` 指定。有設定 Google 而沒有 `http.public_url` 時，`selah serve` 結束，log 寫出 `http.public_url`。

## How to get to it (user POV)

成員開啟 `http://127.0.0.1:18080/`，在登入頁選「以 Google 登入」，在 Google 選帳號後回到作品列表。維運者以[自架指南](../self-hosting/README.md#google-登入)設定 Google 的 OAuth client。

## Driving it with verify-selah

Preconditions:

- verify-selah 的 Launch 已完成，啟動時設定了 `MAILPIT_BIN`。`start.sh` 在 port `18090` 啟動 mock 的 Google，並讓 `selah serve` 以它登入。
- Playwright 的 Chromium 已安裝。

Scenario：

- **以 Google 登入兩次是同一位成員**：執行 `SELAH_URL=http://127.0.0.1:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_MAILPIT_URL=http://127.0.0.1:18025 pnpm e2e google.spec.ts`。`google.spec.ts` 的測試都通過：`e2e-google@selah.test` 以 Google 登入、登出、再登入，每次都看到 50 筆作品；ID token 的簽章、issuer、audience 或 nonce 不正確時，頁面寫 `Google 登入失敗。Google 帳號的 email 必須是成員的 email。請稍後再試，或改用其他方式登入。`，讀 API 得到 `401`；email 沒有對應成員時也一樣；在另一個瀏覽器開啟 callback URL 時，那個瀏覽器沒有登入；email 不以 `@gmail.com` 結尾、沒有 `hd` 的 Google 帳號登入失敗；以 `selah create-admin` 復原的管理者，不能再以已連結、沒有 `hd` 的 Google 帳號登入；同一個瀏覽器先要求登入連結，再以 Google 登入並登出後，登入連結仍能登入；從 App 的登入頁以 Google 登入後，瀏覽器回到 `/app-sign-in` 並顯示「允許 App 登入」，按下後的「開啟 selah App」連結帶回同一個 `state`，換得的 token 讀 `GET /api/v1/music-works` 回 `200`；受邀者從接受邀請頁以 email 相同的 Google 帳號登入後看到作品列表，權限角色是 `contributor`，成員頁顯示他的 Google 姓名，邀請顯示「已接受」。
- **一個 Google 帳號只有一筆登入身分，沒有邀請時不建立成員**：執行上一個 scenario 後，執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "SELECT provider, subject, (SELECT email FROM member WHERE id = member_id) FROM external_identity WHERE member_id = (SELECT id FROM member WHERE email = 'e2e-google@selah.test')"` 與 `--command "SELECT count(*) FROM member WHERE email = 'stranger@selah.test'"`。第一個結果只有一列 `google | subject-e2e-google@selah.test | e2e-google@selah.test`，第二個是 `0`。另一個 E2E 以 `e2e-google-link-<時間>@selah.test` 登入，那些成員的登入身分不在第一個結果中。
- **Callback 通過跨站請求檢查**：執行 `curl -sS -D - -o /dev/null -H 'Sec-Fetch-Site: cross-site' 'http://127.0.0.1:18080/api/v1/sign-in/google/callback?code=x&state=y'`。回應是 `303`，`location` 是 `/sign-in-failed`，不是 `403`。
- **每個 client IP 的 Google 登入上限**：執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --tuples-only --command 'SELECT count(*) FROM provider_sign_in_attempt'`，記下結果。等待 1 分鐘後，執行 21 次 `curl -sS -o /dev/null -w '%{http_code}\n' -H 'X-Forwarded-For: 203.0.113.<n>' http://127.0.0.1:18080/api/v1/sign-in/google`，`<n>` 從 1 到 21。前 20 次輸出 `303`，第 21 次輸出 `429`。再執行一次 `psql`，結果最多比記下的多 20。
- **Provider 的列表**：執行 `curl -sS http://127.0.0.1:18080/api/v1/sign-in-providers`。回應是 `{"items":["google"]}`。
- **沒有設定 Google 的部署**：以 verify-selah 的「Run `selah serve` with other configuration」在 port `18081` 啟動沒有 `SELAH_AUTH__GOOGLE__*` 的 `selah serve`，`SELAH_AUTH__TOTP_KEY` 用 `target/release/selah generate-key` 的輸出，`SELAH_DATABASE__URL` 用 `postgres://selah_app@127.0.0.1:15432/selah`，`SELAH_WEB__DIR` 用 `frontend/apps/web/dist`。`curl -sS http://127.0.0.1:18081/api/v1/sign-in-providers` 回 `{"items":[]}`，在瀏覽器開啟 `http://127.0.0.1:18081/` 的登入頁沒有「以 Google 登入」。
- **Google 連不上時密碼登入正常**：執行 `kill "$(cat "$STATE/oidc-mock.pid")"`。`curl -sS -D - -o /dev/null http://127.0.0.1:18080/api/v1/sign-in/google` 回 `303`，`location` 是 `/sign-in-failed`。再以 README 的測試成員執行 `curl -sS -D - -o /dev/null -H 'Content-Type: application/json' -d '{"email":"curl@selah.test","password":"correct horse battery staple"}' http://127.0.0.1:18080/api/v1/session`，回應是 `204`。這個 scenario 停止 mock，放在最後執行。
- **以真實的 Google 帳號登入**：在 dev 環境以[自架指南](../self-hosting/README.md#google-登入)設定 Google 的 OAuth client，以一位成員的 Google 帳號登入。Web client 顯示作品列表。這個 scenario 需要 Google 的 OAuth client 與真實的帳號，verify-selah 不執行它。

## Gotchas

- Google 對 email 有權威的帳號，在 `selah create-admin` 移除登入身分後，下次登入時再以 email 連結。
- 每個 client IP 的次數存在 `selah serve` 的記憶體。所有 scenario 從同一個 client IP `127.0.0.1` 送出，所以在 1 分鐘內執行「每個 client IP 的 Google 登入上限」與 `pnpm e2e` 時，後執行的請求可能得到 `429`，原因不在 feature。兩者之間等待 1 分鐘。
- mock 一次處理一個請求，`pnpm e2e` 的 workers 同時登入 Google 時會互相等待。
- mock 每次啟動產生新的簽章金鑰，selah 每次登入都重新讀取 discovery 文件與金鑰，所以重新啟動 mock 後不必重新啟動 selah。
