# 成員與邀請

管理者在後台的成員頁查看成員與邀請，並以 email 與權限角色邀請一個人。受邀者以信中的連結設定姓名與密碼，或以 email 相同的 Google 帳號登入，成為成員。信沒有寄出時，管理者產生連結並自己交給受邀者。

## Sub-features

- `membership.members`：`/admin/members` 列出每位成員的姓名、email、權限角色與狀態。`GET /api/v1/members` 以加入的順序分頁列出成員，只有管理者的回應有 email，其他權限角色的 `email` 是 `null`。
- `membership.members-states`：讀取成員列表或目前成員（`GET /api/v1/me`）時，成員頁在「成員」區塊顯示「正在載入成員…」。任何一個失敗時，「成員」區塊顯示原因與「再試一次」。
- `membership.reset-mfa`：成員頁每位其他成員的列有「重設 MFA」。見 [`mfa.reset`](mfa.md)。
- `membership.no-mfa`：`auth.require_mfa` 是 `false` 時，成員頁顯示這個部署沒有要求 MFA。見 [`mfa.not-required`](mfa.md)。
- `membership.invitations`：成員頁列出每筆邀請的 email、權限角色、狀態與連結的期限，新的在前。狀態是 `pending`、`accepted`、`expired` 或 `revoked`。期限已過 30 天的邀請，在下一次有人建立邀請時刪除。
- `membership.invite`：`POST /api/v1/invitations` 建立 7 天後過期的邀請，並以教會的預設語系寄出邀請信。資料庫只存 token 的 hash。同一個 email 原本 `pending` 的邀請變成 `revoked`。Email 已是成員時，server 回 `409`，不建立邀請。
- `membership.accept`：受邀者開啟 `<http.public_url>/invitation#token=<token>`，設定姓名與密碼。他成為 `active` 的成員，權限角色與邀請相同，邀請變成 `accepted`。以 Google 登入時，見 [`google.invitation`](google-sign-in.md)。
- `membership.closed-link`：接受邀請頁寫出連結不能使用的原因：已使用、已過期或已失效。`POST /api/v1/invitation-acceptances` 對這些連結回 `404`。
- `membership.revoke`：管理者撤銷邀請後，連結失效，邀請變成 `revoked`。
- `membership.resend`：管理者重新寄出 `pending` 或 `expired` 的邀請後，舊連結失效，新連結的期限是 7 天。
- `membership.not-sent`：沒有 SMTP 設定，或寄信工作失敗時，成員頁在這筆邀請顯示「信沒有寄出」與「產生連結」。`POST /api/v1/invitations/<id>/link` 回新連結的 token，舊連結失效，期限不變。SMTP 服務暫時失敗時，寄信工作在約 2 小時內重試，重試成功後「信沒有寄出」消失。
- `membership.permissions`：編輯者、`contributor` 與 `viewer` 看不到後台的入口。他們讀取邀請時得到 `404`，建立邀請時得到 `403`。
- `membership.client-limit`：同一個 client IP 在 1 分鐘內第 21 次讀取邀請的連結，或第 21 次接受邀請時，server 回 `429` 與 `Retry-After`。兩者的次數分開計算。
- `membership.audit`：建立、撤銷、重新寄出、產生連結與接受邀請，各在活動紀錄寫一筆，對象是這筆邀請。
- `membership.offline`：裝置斷網時，成員頁顯示「目前離線。連線後才能管理成員與邀請。」，並停用「邀請成員」、「重設 MFA」、「產生連結」、「重新寄出」與「撤銷」。恢復連線後，這些按鈕恢復可用。

## How to get to it (user POV)

管理者登入 `http://localhost:18080/`，按下「後台」，再按下「邀請成員」。受邀者開啟邀請信中的連結。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- verify-selah 的 Launch 以 `MAILPIT_BIN` 啟動了 Mailpit。
- Playwright 的 Chromium 已安裝。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。它是管理者。

Scenario：

- **邀請、接受、過期、重新寄出、撤銷與產生連結**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="<psql 指令>" pnpm e2e membership.spec.ts`。4 個測試都通過。它們依序檢查：
  - `membership.members`、`membership.invite`、`membership.accept` 與 `membership.permissions`。
  - `membership.closed-link`、`membership.resend` 與 `membership.revoke`。
  - `membership.not-sent` 的「信沒有寄出」與「產生連結」。
  - API 延遲、回錯誤與沒有資料時，成員頁與接受邀請頁顯示載入中、錯誤與空狀態。
- **SMTP 服務失敗**：以 verify-selah 的「Make the SMTP service fail, then recover」停止 Mailpit。在成員頁邀請一個新的 email，等待 5 秒後重新載入頁面。這筆邀請顯示「等待回覆」、「信沒有寄出」與「產生連結」。再啟動 Mailpit，等待 40 秒後重新載入。「信沒有寄出」消失，Mailpit 有一封給這個 email 的 `selah 邀請`。
- **沒有 SMTP 設定**：以 [sign-in-link.md](sign-in-link.md) 的「沒有 SMTP 設定」在 port `18081` 啟動 `selah serve`，再執行 `curl -sS -H "Cookie: $(cat "$STATE/cookie")" -H 'Content-Type: application/json' -d '{"email":"no-smtp@selah.test","role":"viewer"}' http://127.0.0.1:18081/api/v1/invitations`。回應的 `mail` 是 `not_sent`。以回應的 `id` 執行 `curl -sS -X POST -H "Cookie: $(cat "$STATE/cookie")" http://127.0.0.1:18081/api/v1/invitations/<id>/link`。回應有 `token`。
- **活動紀錄與 token 的 hash**：邀請一個 email，產生連結，重新寄出，再撤銷。執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "SELECT action FROM audit_event WHERE target_id = '<id>' ORDER BY id" --command "SELECT * FROM invitation WHERE id = '<id>'"`。第一個結果依序是 `invitation.created`、`invitation.link_created`、`invitation.resent` 與 `invitation.revoked`。第二個結果的 `token_hash` 是 32 bytes 的 hash 或空值，沒有 token。
- **斷網時的成員頁**：在成員頁邀請一個 email，再在瀏覽器的開發者工具把網路設為離線。頁面顯示「目前離線。連線後才能管理成員與邀請。」。「邀請成員」、「重新寄出」與「撤銷」不能按。把網路恢復後，訊息消失，三個按鈕可以按。
- **每個 client IP 的上限**：等待 1 分鐘。執行 21 次 `curl -sS -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' -d "{\"token\":\"$(printf '0%.0s' {1..64})\"}" http://localhost:18080/api/v1/held-invitation`。前 20 次輸出 `404`，第 21 次輸出 `429`。

## Gotchas

- 沒有以 `MAILPIT_BIN` 啟動時，`membership.spec.ts` 等不到邀請信而失敗，原因不在 feature。
- 每個 client IP 的次數存在 `selah serve` 的記憶體。所有 scenario 從 `127.0.0.1` 送出，所以 1 分鐘內重跑 `membership.spec.ts` 數次時，接受邀請頁可能顯示次數過多的錯誤，原因不在 feature。
- 寄信工作第一次失敗後 30 秒才重試。Mailpit 停止超過 30 秒時，下一次重試的間隔是 60 秒，「SMTP 服務失敗」等待 40 秒後還沒有信。
- E2E 以 `UPDATE invitation` 建立逾期與沒有寄出的狀態，所以 `membership.spec.ts` 通過不代表寄信失敗的處理正確。「SMTP 服務失敗」檢查它。
- 重新寄出後，`token_hash` 在寄信工作執行之前是空值。
