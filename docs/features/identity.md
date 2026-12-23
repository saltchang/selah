# 密碼登入

維運者以 `selah create-admin` 取得管理者的設定連結。管理者開啟設定連結，設定密碼，再以 email 與密碼登入。沒有登入的人讀不到曲庫。

## Sub-features

- `identity.create-admin`：`selah create-admin --email <email>` 移除這位管理者的密碼、passkey、TOTP、復原碼、登入工作階段與已連結的第三方登入身分，印出設定連結 `<http.public_url>/setup-password#token=<token>`，exit code 是 0。沒有設定 `http.public_url` 時，exit code 是 1，log 寫出這個 key。
- `identity.setup-link`：設定連結只能設定一次密碼，印出後 30 分鐘失效。已使用或逾期的設定連結使 `POST /api/v1/password-setup` 回 `404`，設定密碼頁寫出原因。
- `identity.sign-in`：`POST /api/v1/session` 在 email 與密碼相符時回 `204` 並設定 cookie `__Host-selah_session`，屬性是 `Path=/`、`Secure`、`HttpOnly` 與 `SameSite=Lax`。不相符時回 `401`。成員啟用 TOTP 時，見 [`totp.sign-in`](totp.md)。
- `identity.rate-limit`：同一個 email 在 15 分鐘內密碼登入失敗 5 次後，下一次登入回 `429` 與 `Retry-After`。
- `identity.client-limit`：同一個 client IP 在 1 分鐘內第 21 次密碼登入時，server 回 `429` 與 `Retry-After`，不檢查密碼。Server 以連線對端的位址作為 client IP，IPv6 以 /64 網段計算。只有對端是 `http.trusted_proxies` 列出的反向 proxy 時，server 才取 `X-Forwarded-For` 的最後一個位址。
- `identity.required`：沒有登入工作階段的請求讀 `GET /api/v1/music-works` 時回 `401`；web client 顯示登入頁。
- `identity.sign-out`：`DELETE /api/v1/session` 結束登入工作階段。之後帶原本 cookie 的請求回 `401`。
- `identity.session`：`GET /api/v1/me` 回目前成員的 `role`。Client 依它決定是否顯示後台的入口，以及[修改作品的操作](music-work-detail.md)。登入工作階段失效或成員登出後，另一位成員在同一個分頁登入時，client 先清除前一位成員載入的資料。
- `identity.audit`：建立設定連結、設定密碼、登入成功、登入失敗與登出各在活動紀錄寫一筆。邀請的活動紀錄見 [`membership.audit`](membership.md)。App role 修改或刪除活動紀錄時，PostgreSQL 拒絕。

## How to get to it (user POV)

維運者在 server 上執行 `selah create-admin --email <email> [--config <檔案>]`。管理者在瀏覽器開啟指令印出的設定連結，之後開啟 `http://localhost:18080/` 登入。API 的使用者對 `/api/v1/password-setup` 與 `/api/v1/session` 發請求。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- Playwright 的 Chromium 已安裝。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。

Scenario：

- **未登入讀不到作品列表**：執行 `curl -sS -D - http://localhost:18080/api/v1/music-works`。回應是 `401`，`content-type` 是 `application/problem+json`。再以 verify-selah 的「See the web client as a visitor」截圖。截圖的 h1 是 `登入`，沒有作品。
- **設定密碼、登入、登出，設定連結只能用一次**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm e2e`。`identity.spec.ts` 的測試都通過：開啟設定連結後網址不含 token；設定密碼後頁面寫 `密碼已設定。請用這組密碼登入。`；登入後列表有 50 筆；cookie 的 `secure` 與 `httpOnly` 是 `true`，`sameSite` 是 `Lax`；登出後以原本的 cookie 讀 API 得到 `401`；再開一次同一個設定連結並送出密碼，頁面寫 `這個設定連結已使用過，或已超過 30 分鐘。請向維運者索取新的連結。`。
- **Cookie 的屬性**：執行 `curl -sS -D - -o /dev/null -H 'Content-Type: application/json' -d '{"email":"curl@selah.test","password":"correct horse battery staple"}' http://localhost:18080/api/v1/session`。回應是 `204`，`set-cookie` 是 `__Host-selah_session=<64 個 hex 字元>; Path=/; Max-Age=7776000; Secure; HttpOnly; SameSite=Lax`。
- **逾期的設定連結**：執行 `"$STATE/create-admin" --email expired@selah.test` 取得連結，再執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "UPDATE setup_link SET expires_at = now() - interval '1 minute' WHERE used_at IS NULL"`。以連結的 token 執行 `curl -sS -D - -H 'Content-Type: application/json' -d '{"token":"<token>","password":"correct horse battery staple"}' http://localhost:18080/api/v1/password-setup`。回應是 `404`。
- **登入失敗 5 次後被限制**：執行 6 次 `curl -sS -o /dev/null -D - -H 'Content-Type: application/json' -d '{"email":"throttle@selah.test","password":"not the password!"}' http://localhost:18080/api/v1/session`。前 5 次回 `401`。第 6 次回 `429`，`retry-after` 是 1 到 900 之間的整數。
- **每個 client IP 的密碼登入上限**：等待 1 分鐘，讓其他 scenario 的登入不再計算。執行 21 次 `curl -sS -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' -H 'X-Forwarded-For: 203.0.113.<n>' -d '{"email":"client-<n>@selah.test","password":"not the password!"}' http://localhost:18080/api/v1/session`，`<n>` 從 1 到 21。前 20 次輸出 `401`，第 21 次輸出 `429`。`X-Forwarded-For` 與 email 每次不同，不改變結果。
- **活動紀錄**：以 `curl@selah.test` 登入成功一次，再以錯誤的密碼登入一次。執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "SELECT action, count(*) FROM audit_event e JOIN member m ON m.id = e.member_id WHERE m.email = 'curl@selah.test' GROUP BY action ORDER BY action"`。`sign_in.succeeded` 與 `sign_in.failed` 的筆數各比登入之前多 1。
- **App role 不能改活動紀錄**：執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username selah_app --dbname selah --command "UPDATE audit_event SET action = 'x'"`，再以 `--command 'DELETE FROM audit_event'` 執行一次。PostgreSQL 兩次都回 `permission denied for table audit_event`。
- **登出後 cookie 失效**：以 `curl@selah.test` 登入並取得新的 cookie。執行 `curl -sS -D - -o /dev/null -X DELETE -H "Cookie: <cookie>" http://localhost:18080/api/v1/session`，再執行 `curl -sS -D - -o /dev/null -H "Cookie: <cookie>" http://localhost:18080/api/v1/music-works`。第一個回應是 `204`，第二個是 `401`。
- **另一位成員在同一個分頁登入**：以[成員與邀請](membership.md)的邀請加入一位 `viewer`，並保留另一筆 `pending` 的邀請。管理者在瀏覽器登入，開啟 `/admin/members`。執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "UPDATE session SET revoked_at = now() WHERE revoked_at IS NULL"`。管理者按下「重新寄出」，client 顯示登入頁。在瀏覽器的開發者工具把網路設為慢速，再以這位 `viewer` 登入。畫面上沒有管理者的 email 與邀請。回應到達後，client 開啟首頁，首頁沒有「後台」的入口。這個 scenario 結束所有登入工作階段，之後的 scenario 要重新登入。

## Gotchas

- `selah create-admin` 結束該 email 的所有登入工作階段。對 `e2e@selah.test` 或 `curl@selah.test` 再執行它時，使用它們的 cookie 的 scenario 得到 `401`，原因不在 feature。
- 登入失敗的次數存在 `selah serve` 的記憶體，以 email 計算。重新啟動後次數歸零。「登入失敗 5 次後被限制」用自己的 email；在 15 分鐘內重跑時，第 1 次就回 `429`。
- 每個 client IP 的次數也存在記憶體。所有 scenario 從 `127.0.0.1` 送出，所以 1 分鐘內有其他 scenario 登入時，「每個 client IP 的密碼登入上限」在第 21 次之前就回 `429`。
- `curl` 不把 cookie jar 中帶 `Secure` 的 cookie 送到 `http://127.0.0.1`。Scenario 以 `Cookie` 標頭送出 cookie；改用 `--cookie-jar` 時，每個請求都回 `401`。
- 以 superuser（如 `postgres`）執行「App role 不能改活動紀錄」時，修改會成功。確認 `--username` 是 `selah_app`。
- 環境中有 `SELAH_` 開頭的變數時，直接執行的 `selah create-admin` 把它當成設定而失敗。`$STATE/create-admin` 以 `env -i` 執行，不受影響。
