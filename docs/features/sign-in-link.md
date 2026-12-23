# 登入連結

成員在登入頁輸入 email，selah 把登入連結寄到這個 email。成員在同一個瀏覽器開啟連結並按下「登入」，就以這位成員登入。維運者沒有設定 SMTP 時，selah 沒有這種登入方法。

## Sub-features

- `sign-in-link.request`：`POST /api/v1/sign-in-links` 回 `202`，並設定 cookie `__Host-selah_sign_in_attempt`，屬性是 `Path=/`、`Max-Age=600`、`Secure`、`HttpOnly` 與 `SameSite=Lax`。只有成員的 email 收到信，已知與未知的 email 得到相同的回應。
- `sign-in-link.sign-in`：`POST /api/v1/sign-in-links/session` 在連結屬於這個瀏覽器的 attempt cookie 時回 `204`，並設定 cookie `__Host-selah_session`。
- `sign-in-link.once`：已使用、超過 10 分鐘、不是這個瀏覽器最新要求的，或屬於另一個瀏覽器的連結使 `POST /api/v1/sign-in-links/session` 回 `404`，登入連結頁寫出原因。
- `sign-in-link.app`：沒有登入的成員在 Tauri App 開啟的 `/app-sign-in` 頁看到登入方式。成員要求登入連結時，`POST /api/v1/sign-in-links` 收下 App 的 `code_challenge` 與 `state`，存在 cookie `__Host-selah_app_sign_in` 10 分鐘。成員以信中的連結登入後，登入連結頁直接顯示「允許 App 登入」。
- `sign-in-link.rate-limit`：同一個 email 在 1 小時內要求 5 次後，下一次要求回 `429` 與 `Retry-After`。同一個 client IP 在 1 小時內第 21 次要求時，server 回 `429` 與 `Retry-After`，不寄信。
- `sign-in-link.retry`：SMTP 服務暫時失敗時，寄信工作在 30 秒後重試，之後每次的間隔加倍。第 5 次在連結失效前開始，它失敗後工作標為 `failed`。SMTP 服務以 5xx 拒絕這封信時，工作立即標為 `failed`。SMTP 服務失敗時，其他 API 照常回應。Log 與工作的錯誤只寫 SMTP 的回應碼，不寫 email。
- `sign-in-link.no-smtp`：沒有 `smtp` 設定時，`selah serve` 照常啟動，`GET /api/v1/sign-in-methods` 回 `{"sign_in_link":false,"passkey":false}`，登入頁沒有「寄登入連結給我」按鈕，`POST /api/v1/sign-in-links` 回 `404`。

## How to get to it (user POV)

成員開啟 `http://localhost:18080/`，在登入頁輸入 email，按下「寄登入連結給我」。成員開啟信中的 `<http.public_url>/sign-in-link#token=<token>`，再按下「登入」。維運者以 `smtp.host`、`smtp.port`、`smtp.tls` 與 `smtp.from` 設定 SMTP 服務。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- verify-selah 的 Launch 以 `MAILPIT_BIN` 啟動了 Mailpit。SMTP port 是 `11025`，Mailpit API port 是 `18025`。
- Playwright 的 Chromium 已安裝。

Scenario：

- **以登入連結登入一次，另一個瀏覽器不能用，已知與未知的 email 回應相同，第 6 次要求被拒絕**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm e2e`。`sign-in-link.spec.ts` 的 5 個測試都通過：從 App 的登入頁要求連結並以它登入後，頁面顯示「允許 App 登入」，按下後換得 App 的 token；開啟信中的連結後網址不含 token；按下「登入」後列表有 50 筆；再開一次同一個連結，頁面寫 `這個登入連結已使用過、已超過 10 分鐘、不是這個瀏覽器最新要求的連結，或屬於另一個瀏覽器。請在開啟連結的瀏覽器重新要求連結。`；另一個瀏覽器開啟連結後讀 API 得到 `401`；已知與未知的 email 都得到 `202` 與相同的 body，只有已知的 email 收到信；同一個 email 的 6 次要求依序回 `202` 5 次與 `429`。
- **超過 10 分鐘的連結**：以 `curl -sS -D - -H 'Content-Type: application/json' -d '{"email":"<成員的 email>"}' http://localhost:18080/api/v1/sign-in-links` 要求連結，記下 `set-cookie` 的 `__Host-selah_sign_in_attempt=<值>`。從 verify-selah 的「Read the mails that selah sent」取出信中 `#token=` 後的 token。執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "UPDATE sign_in_attempt SET expires_at = now() - interval '1 minute' WHERE used_at IS NULL"`。再執行 `curl -sS -D - -H "Cookie: __Host-selah_sign_in_attempt=<值>" -H 'Content-Type: application/json' -d '{"token":"<token>"}' http://localhost:18080/api/v1/sign-in-links/session`。回應是 `404`。
- **SMTP 服務暫時失敗**：以 verify-selah 的「Make the SMTP service fail, then recover」停止 Mailpit。以成員的 email 要求一次連結，回應是 `202`。`$STATE/selah.jsonl` 有一行 `level` 是 `WARN`，`message` 是 `a background job failed; it runs again later`。執行 `curl -sS -D - http://localhost:18080/api/v1/music-works`，回應是 `401`，不是 `5xx`。再啟動 Mailpit。等待 40 秒後，Mailpit 有一封給這個 email、主旨是 `selah 登入連結 | selah sign-in link` 的信。
- **沒有 SMTP 設定**：執行 `env -i PATH="$PATH" SELAH_AUTH__TOTP_KEY="$(target/release/selah generate-key)" SELAH_DATABASE__URL=postgres://selah_app@127.0.0.1:15432/selah SELAH_HTTP__ADDR=127.0.0.1:18081 SELAH_METRICS__ADDR=127.0.0.1:19091 SELAH_WEB__DIR=frontend/apps/web/dist SELAH_AUTH__REQUIRE_MFA=false target/release/selah serve`。Log 有 `no SMTP configuration; members have no sign-in link`，`http://127.0.0.1:18081/health/ready` 回 `200`。`curl -sS http://127.0.0.1:18081/api/v1/sign-in-methods` 回 `{"sign_in_link":false,"passkey":false}`。以 verify-selah 的「See the web client as a visitor」截圖 `http://127.0.0.1:18081/`，截圖只有「登入」按鈕，沒有「寄登入連結給我」。

## Gotchas

- 沒有以 `MAILPIT_BIN` 啟動時，selah 沒有 SMTP 設定，`sign-in-link.spec.ts` 與「SMTP 服務暫時失敗」失敗，原因不在 feature。
- 要求的次數存在 `selah serve` 的記憶體，以 email 計算，1 小時內不歸零。E2E 每次執行用新的 email。以 `curl` 重跑 scenario 時，同一個 email 在 1 小時內第 6 次要求就回 `429`。
- 每個 client IP 的次數也存在記憶體，1 小時內不歸零。所有 scenario 從 `127.0.0.1` 送出，所以 1 小時內要求超過 20 次登入連結時，後面的要求回 `429`，原因不在 feature。這時重新啟動 `selah serve`。
- 寄信工作第一次失敗後 30 秒才重試。Mailpit 停止超過 30 秒時，下一次重試的間隔是 60 秒，「SMTP 服務暫時失敗」等待 40 秒後還沒有信。
- `UPDATE sign_in_attempt` 讓所有未使用的 attempt 都逾期，同時進行的 E2E 會失敗。
- Cookie 或 token 抄錯時，「超過 10 分鐘的連結」也回 `404`，scenario 通過卻沒有證明逾期的連結被拒絕。Token 要取自這次要求寄出的信，cookie 要取自同一次要求的回應。
