# Feature files

每個檔案描述 selah 的一項 feature，以及以 [verify-selah](../../.claude/skills/verify-selah/SKILL.md) skill 重跑的 scenario。

## 索引

- [web-client.md](web-client.md)：開啟 web client 的頁面，以及每個回應帶的 HTTP 安全標頭。
- [routes.md](routes.md)：client 的網址、找不到頁面、登入後回到原來的網址、search 參數的預設值、換頁後的 focus、上一頁的捲動位置與減少動態效果。
- [health-and-metrics.md](health-and-metrics.md)：`/health/live`、`/health/ready` 與 metrics port。
- [selah-serve.md](selah-serve.md)：`selah serve` 的設定、啟動時的 migration 檢查、log 與 graceful shutdown。
- [selah-migrate.md](selah-migrate.md)：`selah migrate` 套用 migration，以及 app role 的權限。
- [identity.md](identity.md)：`selah create-admin` 的設定連結、設定密碼、密碼登入、登出，以及活動紀錄。
- [google-sign-in.md](google-sign-in.md)：以 Google 帳號登入、登入身分的連結、以 Google 帳號接受邀請，以及沒有設定 Google 的部署。
- [sign-in-link.md](sign-in-link.md)：要求登入連結、以登入連結登入、寄信重試，以及沒有 SMTP 設定的部署。
- [totp.md](totp.md)：在個人設定啟用與停用 TOTP、登入時輸入 TOTP 碼或復原碼、重新產生復原碼、次數上限，以及 `selah generate-key`。
- [passkey.md](passkey.md)：在個人設定登錄、命名與移除 passkey、以 passkey 登入 web client 與 Tauri App、唯一的登入方法，以及沒有網域的部署。
- [mfa.md](mfa.md)：管理者與編輯者設定 MFA 的畫面、只有 passkey 的管理者與編輯者、最後一種 MFA、管理者重設成員的 MFA，以及以 `auth.require_mfa` 關閉要求的部署。
- [reauthentication.md](reauthentication.md)：登入超過 15 分鐘後，做敏感操作前以 passkey、密碼與 TOTP 碼重新驗證，包括 Tauri App、次數上限與直接呼叫 API。
- [membership.md](membership.md)：後台的成員頁、以 email 邀請、接受邀請、撤銷與重新寄出、信沒有寄出時的連結、權限角色與活動紀錄。
- [home.md](home.md)：首頁的經文、搜尋的欄位、最近開過的版本、離線的列表，以及 `GET /api/v1/recent-versions` 與 `PUT /api/v1/recent-versions/{id}`。
- [music-works.md](music-works.md)：作品列表頁、cursor 分頁、介面語系，以及 `GET /api/v1/music-works`。
- [people.md](people.md)：作品與版本的署名、加入既有或新的人物、移除署名、人物頁、修改人物的名稱、權限角色與活動紀錄。
- [search.md](search.md)：以標題、副標題、編號、人物的名稱、主題、書卷或歌詞搜尋作品與版本、以調、BPM、拍號、語言、主題與譜種篩選、搜尋人物、結果的分頁、網址中的搜尋字串與篩選條件、輸入時的建議、斷網時的停用，以及 `GET /api/v1/search` 與 `GET /api/v1/search/suggestions`。
- [music-work-detail.md](music-work-detail.md)：作品詳情的 side panel 與全頁、依版本類型分組的版本、修改五個欄位、欄位的錯誤、同時編輯的訊息、離線的畫面，以及權限角色看得到的操作。
- [work-links.md](work-links.md)：作品的主題、經文出處與相關的作品、有同一個主題的作品、以主題與書卷搜尋，以及權限角色看得到的操作。
- [version-detail.md](version-detail.md)：版本詳情的 side panel 與全頁、打開樂譜、修改歌詞以外的七個欄位、重複的編號、同時編輯的訊息、離線的畫面，以及權限角色看得到的操作。
- [lyrics.md](lyrics.md)：版本詳情的歌詞、新增、排序、修改與刪除段落、純歌詞檢視、跳到段落、歌詞的 `lang`、以歌詞搜尋，以及離線的歌詞。
- [music-work-changes.md](music-work-changes.md)：建立與修改作品的 API、讀取一件作品的 API、同時編輯、重送的請求、跨站的請求、權限角色與活動紀錄。
- [create-and-delete.md](create-and-delete.md)：新增作品的畫面、標題相同的作品、新增版本、版本的編號、刪除作品與版本、權限角色、活動紀錄，以及重複使用的 `Idempotency-Key`。
- [score-page.md](score-page.md)：樂譜頁的譜種、翻頁、縮放、平移、下載、上傳的表單、離線的畫面，以及權限角色看得到的操作。
- [service-mode.md](service-mode.md)：一個版本的全螢幕服事模式、以鍵盤、踏板、點畫面或滑動翻頁、切換譜種與深色、螢幕保持開啟、自動存到裝置，以及斷網時開啟。
- [score-files.md](score-files.md)：上傳 PDF、MusicXML 與 MIDI 的樂譜檔、樂譜格式的判斷、慢速上傳的逾時、下載與 `Range`、取代與清理，以及 `selah check-storage`。
- [tauri-app.md](tauri-app.md)：Linux 桌面與 Android 的 Tauri App 以系統瀏覽器登入（包括 App 的程序結束後）、看首頁與作品列表、開啟成員頁與接受邀請頁、登出、bearer token，以及 server 或 App 需要更新的訊息，包括實機檢查表。
- [offline.md](offline.md)：把作品與 PDF 樂譜檔存到裝置、斷網時開啟、儲存失敗的訊息、登出與撤銷時刪除離線儲存，包括 Android 的實機檢查表。
- [releases.md](releases.md)：發行版的 image tag、平台、簽章與 attestation 的驗證、附上的 Compose 檔、release notes 的升級限制，以及 beta 與 stable 兩個 channel。它的 scenario 需要一個公開的發行版，不用 verify-selah 的 Launch。
- [reference-deployment.md](reference-deployment.md)：以 `deploy/` 的 Docker Compose 檔啟動 selah 與 Caddy、migration 失敗時不啟動 selah，以及升級、備份與還原。它的 scenario 需要 Docker，不用 verify-selah 的 Launch。
- [design-system.md](design-system.md)：設計系統的 design token、對比檢查、Storybook 與它的 image、「動作與表單」的元件、浮層與回饋的元件、版面的元件、「管理與回饋」的元件、「歌單與服事模式」的元件、React Aria Components 內建文字的語系、story 的檢查、AI 用的指令、lint 與分層檢查。它的 scenario 不用 verify-selah 的 Launch。
- [board.md](board.md)：Storybook 的 Board 在一張畫布上顯示每個頁面的六種畫面與每個元件的 story、縮放與平移、外觀改變的畫面修改前與修改後的圖，以及每個寬度的水平溢出檢查。它的 scenario 不用 verify-selah 的 Launch。
- [visual-comparison.md](visual-comparison.md)：CI 的 `ui-check` 比對 PR head 與 merge-base 的 story 截圖、label `ui-change`、差異的圖、PR body 的「外觀改變」區塊、merge-base 截圖的 cache，以及 `ui-check` 比對全部或 skipped 的時機。它的 scenario 需要 GitHub 的 PR，不用 verify-selah 的 Launch。

## 所有 scenario 需要的狀態

- verify-selah skill 的 Launch 已完成，`selah serve` 與它的 PostgreSQL 在執行中。
- 這個 `selah serve` 的 `auth.require_mfa` 是 `false`，這是 Launch 的預設。[mfa.md](mfa.md) 的 scenario 例外。
- 登入的測試成員：需要登入的 `curl` scenario 送出 `$STATE/cookie` 中的 cookie。以下列指令建立它一次：

  ```sh
  link=$("$STATE/create-admin" --email curl@selah.test)
  curl -sS -o /dev/null -H 'Content-Type: application/json' \
    -d "{\"token\":\"${link##*token=}\",\"password\":\"correct horse battery staple\"}" \
    http://localhost:18080/api/v1/password-setup
  curl -sS -D - -o /dev/null -H 'Content-Type: application/json' \
    -d '{"email":"curl@selah.test","password":"correct horse battery staple"}' \
    http://localhost:18080/api/v1/session | sed -n 's/^set-cookie: \([^;]*\);.*/\1/ip' >"$STATE/cookie"
  ```

- HTTP port 是 `18080`，metrics port 是 `19090`，Mailpit API port 是 `18025`。改用其他 port 時，scenario 的網址也改用同一個 port。

## 執行 scenario 的規則

- 在 worktree 的根目錄執行指令。
- `$STATE`、`$PG_BIN` 與 `$EVIDENCE` 的意思與 verify-selah skill 相同。
- `pnpm e2e` 需要 `SELAH_CREATE_ADMIN="$STATE/create-admin"` 與 `SELAH_MAILPIT_URL=http://127.0.0.1:18025`。E2E 以它建立 `e2e@selah.test`、`e2e-identity@selah.test` 與 `e2e-google@selah.test` 三位管理者，並把前者的登入工作階段存在 `frontend/apps/web/test-results/member-session.json`。
- 對資料庫執行 SQL 的 E2E 測試需要 `SELAH_PSQL`。它是以 superuser 連到 Launch 的 PostgreSQL 的 `psql` 指令，例如 `"$PG_BIN/psql --quiet --set ON_ERROR_STOP=1 --host 127.0.0.1 --port 15432 --username postgres --dbname selah"`。沒有設定它時，測試以 `deploy/compose.yaml` 的 PostgreSQL 執行 SQL。verify-selah 的 Launch 沒有那個 container，所以測試失敗，原因不在 feature。
- 改變狀態的 scenario（停止 PostgreSQL、送出終止訊號）放在最後執行，或在執行後重新 Launch。
