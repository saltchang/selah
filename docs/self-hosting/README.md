# 自架指南

本指南給教會的維運者。它說明怎麼以參考部署在一台主機上安裝 selah。參考部署的內容與規則見[自架營運](../architecture/operations.md#發行與部署)。

## 選擇發行版

只安裝 stable 版。Stable 版是本專案在 beta 環境驗收過的發行版：

- 在 [Releases](https://github.com/saltchang/selah/releases)，stable 版標為 Latest，或沒有 Pre-release 標記。標為 Pre-release 的發行版還在 beta channel，不要安裝。
- 不以參考部署安裝時，使用 image tag `stable`，或固定一個 stable 版的 `X.Y.Z`。`X.Y` 與 `X` 也只指向 stable 版。本專案不提供 `latest` tag。

## 安裝

主機需要：

- Docker Engine 與 Docker Compose 2。
- 一個 DNS 紀錄指向這台主機的網域。
- 對外開放的 TCP port 80、TCP port 443 與 UDP port 443。Caddy 以 port 80 與 443 取得憑證，以 UDP port 443 提供 HTTP/3。

步驟：

1. 從 repo 的 [Releases](https://github.com/saltchang/selah/releases) 下載 [stable 版](#選擇發行版)附的 `selah-deploy-X.Y.Z.tar.gz`，在主機上解開，再進入解開的目錄。這個目錄有 `compose.yaml`、`.env.example`、`Caddyfile`、`postgres/init.sh`、`verify-release.sh`、`backup.sh` 與 `restore.sh`；`compose.yaml` 釘選同一個發行版的 image。

   ```sh
   tar --extract --gzip --file selah-deploy-X.Y.Z.tar.gz
   cd selah-deploy-X.Y.Z
   ```

2. 在這個目錄把設定範例複製成 `.env`：

   ```sh
   cp .env.example .env
   ```

3. 驗證 image 來自本 repo 的 CI。這個指令需要 [cosign](https://docs.sigstore.dev/cosign/system_config/installation/) 3 以上與登入 GitHub 的 [gh](https://cli.github.com/)，並印出簽章、build provenance 與 SBOM 各自的驗證結果。任何一項失敗時，指令以非 0 的 exit code 結束；這時不要執行這個 image。

   ```sh
   ./verify-release.sh X.Y.Z
   ```

4. 在 `.env` 設定這 5 個值：

   | 設定 | 值 |
   | --- | --- |
   | `SELAH_DOMAIN` | 成員開啟的網域，如 `selah.example.org` |
   | `POSTGRES_PASSWORD` | PostgreSQL 的 superuser 的密碼 |
   | `SELAH_MIGRATOR_PASSWORD` | Migration role 的密碼 |
   | `SELAH_APP_PASSWORD` | App role 的密碼 |
   | `SELAH_TOTP_KEY` | [TOTP 金鑰](#totp-金鑰) |

   3 個密碼各用不同的值，只用英文字母與數字。`openssl rand -hex 32` 產生一個。

   以下列指令產生 TOTP 金鑰。把 `X.Y.Z` 換成第 1 步的版本號：

   ```sh
   docker run --rm ghcr.io/saltchang/selah:X.Y.Z generate-key
   ```

5. 啟動 selah：

   ```sh
   docker compose up --detach --wait
   ```

   Migration 失敗時，selah 不啟動，指令以非 0 的 exit code 結束。

6. 確認 selah 能服務。把網域換成 `SELAH_DOMAIN` 的值：

   ```sh
   curl --silent --output /dev/null --write-out '%{http_code}\n' https://selah.example.org/health/ready
   ```

   輸出 `200` 時，selah 已啟動。Caddy 第一次啟動時要取得憑證，所以前 1 分鐘內指令可能失敗。

7. 建立第一位管理者。沒有登入的人讀不到曲庫，所以這一步之前沒有人能使用 selah：

   ```sh
   docker compose run --rm --no-deps -T selah create-admin --email <管理者的 email>
   ```

   這個指令印出一個設定連結，開頭是 `.env` 的 `SELAH_PUBLIC_URL`。設定連結只能用一次，30 分鐘後失效。管理者在瀏覽器開啟它，設定密碼，再以這個 email 與密碼登入。管理者忘記密碼時，對同一個 email 再執行一次：selah 移除這位管理者的密碼、passkey、TOTP、復原碼與登入工作階段，再印出新的設定連結。

PostgreSQL 只在第一次建立資料目錄時設定密碼。之後修改 `.env` 的密碼不會改變 PostgreSQL 中的密碼：修改 `SELAH_MIGRATOR_PASSWORD` 使 migration 失敗，修改 `SELAH_APP_PASSWORD` 使 selah 無法連線。

## TOTP 金鑰

成員能在個人設定啟用 TOTP。selah 以 TOTP 金鑰加密每位成員的 TOTP secret。金鑰是 `.env` 的 `SELAH_TOTP_KEY`，參考部署把它傳給 selah 的 `auth.totp_key`。沒有金鑰或金鑰的格式錯誤時，selah 不啟動，並在 log 寫出 `auth.totp_key` 與 `selah generate-key`。

把金鑰存在密碼管理工具，不要和備份放在一起。遺失金鑰或換成另一個金鑰時：

- 已啟用 TOTP 的成員不能以 TOTP 碼登入。沒有任何方法能取回他們的 TOTP secret。
- 成員能以復原碼登入，再於個人設定以另一個復原碼停用 TOTP，並重新啟用。
- 成員沒有復原碼時，依 [MFA](#mfa) 重設 MFA。
- 沒有啟用 TOTP 的成員不受影響。

## MFA

管理者與編輯者必須用 MFA：以 passkey 登入，或以其他登入方法加 TOTP 碼登入。還沒有 MFA 的管理者或編輯者登入後，只能設定 passkey 或 TOTP。設定完成後，他才能使用 selah。這項要求也適用於升級前就有的管理者與編輯者：升級後，他們的下一個請求只能設定 MFA。

這項要求的設定是 selah 的 `auth.require_mfa`，參考部署以 `.env` 的 `SELAH_REQUIRE_MFA` 傳給它。預設值是 `true`，正式的部署不要關閉它。

開發或測試用的部署能在 `.env` 設定 `SELAH_REQUIRE_MFA=false`。這時：

- 沒有 MFA 的管理者與編輯者只用密碼就能登入。
- 已啟用 TOTP 的成員登入時仍要輸入 TOTP 碼。
- selah 每次啟動時在 log 寫一筆 `warn`，後台的成員頁也顯示這個部署沒有要求 MFA。

成員遺失 MFA 時，依部署還有沒有其他管理者處理：

- 還有另一位能登入的管理者時，這位管理者先確認該成員的身分，再於後台的成員頁按「重設 MFA」。selah 移除該成員的 TOTP、復原碼與 passkey，並登出該成員的所有裝置。該成員以密碼、登入連結或 Google 登入，再重新設定 MFA。
- 唯一的管理者遺失 MFA 時，維運者對這位管理者執行 `selah create-admin`。管理者不能重設自己的 MFA。

## Passkey

成員能在個人設定登錄 passkey，之後以 passkey 登入。Passkey 屬於 `.env` 的 `SELAH_PUBLIC_URL` 的網域，如 `selah.example.org`。`SELAH_PUBLIC_URL` 的 host 是 IP 位址時，selah 不提供 passkey，登入頁也不顯示「以 passkey 登入」。

換網域後，舊網域的 passkey 不能登入 selah。沒有任何方法能把 passkey 移到新的網域。換網域之前與之後依下列步驟進行：

1. 換網域之前，請每位成員確認能以 passkey 以外的方法登入，如密碼或登入連結。請管理者與編輯者也啟用 TOTP：只有 passkey 的管理者與編輯者換網域後不能登入。
2. 換網域之後，請成員以這個方法登入，在個人設定移除舊的 passkey，再登錄新的 passkey。
3. 管理者與編輯者只有舊網域的 passkey 時，依 [MFA](#mfa) 重設 MFA。

## Google 登入

成員能以 Google 帳號登入。Google 帳號的 email 必須和一位成員的 email 相同；selah 不以 Google 帳號建立成員。

1. 在 [Google Cloud console](https://console.cloud.google.com/) 選一個 project，開啟「Google Auth Platform」。Project 還沒有設定時，在「Overview」按「Get started」，填寫 app 名稱與 user support email，「Audience」選「External」。
2. selah 只要求 `openid` 與 `email` 兩個 scope，所以不用在「Data Access」加入 scope。只要求這兩個 scope 的 app 在「Audience」的「Publishing status」為「Testing」時，成員不必是 test user 也能登入。
3. 在「Clients」按「Create client」，「Application type」選「Web application」。
4. 在 client 的「Authorized redirect URIs」加入 `<SELAH_PUBLIC_URL>/api/v1/sign-in/google/callback`，如 `https://selah.example.org/api/v1/sign-in/google/callback`。這個 URL 必須和 `.env` 的 `SELAH_PUBLIC_URL` 一致。
5. 按「Create」。Google 只在這時顯示 client secret，之後只顯示它的最後 4 個字元。在 `compose.yaml` 的目錄建立 `google.env`，寫入 client 的 ID 與 secret：

   ```sh
   SELAH_AUTH__GOOGLE__CLIENT_ID=<client ID>
   SELAH_AUTH__GOOGLE__CLIENT_SECRET=<client secret>
   ```

   以 `chmod 600 google.env` 讓其他使用者讀不到 client secret。

6. 重新建立 selah 的 container：

   ```sh
   docker compose up --detach --wait
   ```

7. 開啟登入頁，確認頁面有「以 Google 登入」。以一位成員的 Google 帳號登入，selah 顯示首頁。

要關閉 Google 登入，刪除 `google.env` 並重新建立 selah 的 container；登入頁就不再顯示「以 Google 登入」。selah 連不上 Google 時，只有 Google 登入失敗，密碼登入照常運作。

## 反向 proxy

參考部署的 Caddy 終止 TLS，並把請求轉給 selah。Caddy 的預設設定就符合 selah 的 [TLS 規則](../architecture/security.md#後量子密碼)，所以 `Caddyfile` 不需要修改。

selah App 只連線到憑證受公開信任的 server。規則見 [security.md 的 Tauri App 規則 8](../architecture/security.md#tauri-app)。Caddy 從公開的 certificate authority 取得的憑證符合這個條件。以教會自己的 CA 簽發的憑證，App 不接受，成員只能用網頁。

Caddy 在 Docker 網路 `172.31.81.0/29` 上以固定位址 `172.31.81.2` 連到 selah，並把連線的來源位址寫進 `X-Forwarded-For`，不採用 client 送來的 `X-Forwarded-For`。selah 只相信這個位址送來的 `X-Forwarded-For`，所以以成員的 IP 計算登入次數。主機的其他網路已經使用這個網段時，`docker compose up` 會失敗；這時改 `compose.yaml` 的網段與 Caddy 的位址，並把 `.env` 的 `SELAH_TRUSTED_PROXIES` 設成新的位址。

要改用自己的反向 proxy：

1. 已經安裝時，先停止並刪除 Caddy 的 container：

   ```sh
   docker compose rm --stop --force caddy
   ```

2. 刪除 `.env` 的 `COMPOSE_PROFILES=caddy` 一行。Docker Compose 就不再啟動 Caddy。
3. 讓反向 proxy 把請求轉給 `127.0.0.1:8080`。selah 的 HTTP port 只對這台主機開放。成員開啟的網址不是 `https://<SELAH_DOMAIN>` 時，把 `.env` 的 `SELAH_PUBLIC_URL` 改成該網址。
4. 反向 proxy 的 TLS 設定遵守[後量子密碼](../architecture/security.md#後量子密碼)的規則 1。
5. 反向 proxy 覆寫 selah 送出的標頭時，遵守[發行與部署](../architecture/operations.md#發行與部署)的規則 4。
6. 設定 selah 計算登入次數的 client IP。selah 對每個 client IP 限制登入與寄登入連結的次數。沒有這一步時，selah 把所有經過反向 proxy 的請求算成反向 proxy 一個 client，所以所有成員共用同一個上限。只有同時符合下列條件時，才做這一步：
   - 反向 proxy 把它收到的連線的來源位址，放在 `X-Forwarded-For` 的最後一個位址。
   - 除了反向 proxy，沒有其他程式從同一個位址連到 selah 的 HTTP port。

   符合時，把 `.env` 的 `SELAH_TRUSTED_PROXIES` 設成 selah 看到的反向 proxy 位址，例如 `[172.18.0.1]`，再執行 `docker compose up --detach`。不符合時，任何人都能送出偽造的 `X-Forwarded-For`，避開每個 client IP 的上限。

## 升級

升級前讀新發行版的 release notes 的「升級」一節。它列出能直接升到這個發行版的最舊發行版；目前的發行版比它舊時，先升到它。

以下步驟在各發行版目錄的上一層目錄執行。升級後保留舊的目錄，[回退](#回退)時要用。

1. 設定目前的版本號與新的 [stable 版](#選擇發行版)的版本號，如：

   ```sh
   OLD=0.2.0
   NEW=0.3.0
   ```

2. 下載並解開新的發行版：

   ```sh
   curl --fail --location --remote-name "https://github.com/saltchang/selah/releases/download/v$NEW/selah-deploy-$NEW.tar.gz"
   tar --extract --gzip --file "selah-deploy-$NEW.tar.gz"
   ```

3. 驗證新的 image，方法同[安裝](#安裝)的第 3 步：

   ```sh
   "selah-deploy-$NEW/verify-release.sh" "$NEW"
   ```

4. 舊的 `.env` 沒有 `SELAH_TOTP_KEY` 時，產生一個 [TOTP 金鑰](#totp-金鑰)並加進舊的 `.env`，讓[回退](#回退)後再次升級時沿用同一個金鑰：

   ```sh
   grep --quiet '^SELAH_TOTP_KEY=.' "selah-deploy-$OLD/.env" ||
     printf '\nSELAH_TOTP_KEY=%s\n' "$(docker run --rm "ghcr.io/saltchang/selah:$NEW" generate-key)" >> "selah-deploy-$OLD/.env"
   ```

   把設定複製到新的目錄：

   ```sh
   cp "selah-deploy-$OLD/.env" "selah-deploy-$NEW/"
   if [ -f "selah-deploy-$OLD/google.env" ]; then cp "selah-deploy-$OLD/google.env" "selah-deploy-$NEW/"; fi
   ```

5. [備份](#備份)。指令最後印出 dump 的路徑；release notes 不允許以 image 回退時，回退要用這個 dump。

   ```sh
   sudo "selah-deploy-$NEW/backup.sh" /var/backups/selah
   ```

6. 啟動新的發行版。Docker Compose 先執行新發行版的 migration，成功後才以新的 image 重新建立 selah 的 container。Migration 失敗時，指令以非 0 的 exit code 結束；這時照[回退](#回退)改回舊的發行版。

   ```sh
   cd "selah-deploy-$NEW"
   docker compose up --detach --wait
   ```

7. 確認 selah 能服務。輸出 `200` 時，selah 以新的發行版服務：

   ```sh
   curl --silent --output /dev/null --write-out '%{http_code}\n' http://127.0.0.1:8080/health/ready
   ```

8. 讓每天的備份改用新目錄的 `backup.sh`：

   ```sh
   sudo crontab -l | sed "s|/selah-deploy-$OLD/backup.sh|/selah-deploy-$NEW/backup.sh|" | sudo crontab -
   ```

## 回退

回退在新發行版的目錄執行，`OLD` 與 `NEW` 是[升級](#升級)第 1 步的值。

Migration 失敗，或新的發行版有 bug 而 release notes 允許以 image 回退到 `OLD` 時，以舊的目錄只啟動舊發行版的 selah。資料庫可能已有新發行版的 migration，舊發行版的 `selah migrate` 遇到它不認得的 migration 時失敗，所以 `--no-deps` 跳過 migration；舊發行版的 `selah serve` 能在新的 schema 上執行。

```sh
cd "../selah-deploy-$OLD"
docker compose up --detach --wait --no-deps selah
```

再次升級之前，在舊的目錄只以這個指令啟動 selah。

舊的發行版不支援 [TOTP](../features/totp.md) 時，啟用 TOTP 的成員在回退後只以密碼、登入連結或 Google 就能登入。再次升級後，selah 恢復要求 TOTP 碼，但回退期間建立的登入工作階段仍然有效。

`0.3.0` 與更舊的發行版只認得 PDF 樂譜檔。編輯者在升級後上傳過 MusicXML 或 MIDI 的樂譜檔時，回退到這些發行版後，含這種樂譜檔的作品回 `500`，成員不能開啟它的版本與樂譜。其他作品不受影響，資料也沒有遺失。再次升級後，這些作品恢復正常。回退之前，在新發行版的目錄以這個指令列出這種樂譜檔的數量：

```sh
docker compose exec postgres psql --username postgres --dbname selah --command "SELECT count(*) FROM score_file WHERE format <> 'pdf'"
```

數量不是 0，而且這些作品在回退期間必須能開啟時，照下一段還原升級前的備份。還原會刪除升級後寫入的資料。

Release notes 不允許以 image 回退到 `OLD` 時，舊的發行版不能在新的 schema 上執行。這時以舊的發行版還原升級前的備份。把 `<dump>` 換成升級第 5 步印出的路徑；舊的目錄沒有 `restore.sh` 時，先從新的目錄複製一份：

```sh
cd "../selah-deploy-$OLD"
if [ ! -f restore.sh ]; then cp "../selah-deploy-$NEW/restore.sh" .; fi
sudo ./restore.sh /var/backups/selah <dump>
```

[還原](#還原)說明 `restore.sh` 的輸出。升級後新增或修改的資料不在這個備份中，回退後就不存在。

## 備份

`backup.sh` 先以 PostgreSQL container 中的 `pg_dump` 把資料庫 dump 成一個檔案，再把備份目錄還沒有的樂譜檔複製到備份目錄的 `score-files/`。備份目錄保留最近 14 份 dump；教會刪除的樂譜檔在 14 次備份後從備份刪除。只有執行指令的使用者讀得到備份。指令需要 Docker 的權限，以下以 `sudo` 執行。

1. 在目前發行版的目錄備份一次，確認指令成功。指令最後印出 dump 的路徑：

   ```sh
   sudo ./backup.sh /var/backups/selah
   ```

2. 以 root 的 crontab 每天 3 點備份：

   ```sh
   (sudo crontab -l 2>/dev/null; echo "0 3 * * * $PWD/backup.sh /var/backups/selah") | sudo crontab -
   ```

3. 把備份加密，再複製到另一台主機或雲端儲存。`gpg` 詢問一個密碼，這個密碼與 `.env` 一起存在密碼管理工具：

   ```sh
   sudo tar --create --directory /var/backups selah | gpg --symmetric --cipher-algo AES256 --output selah-backup.tar.gpg
   scp selah-backup.tar.gpg <另一台主機>:
   ```

備份不包含 `.env` 與 `google.env`。把這兩個檔案存在密碼管理工具；還原時需要相同的 `.env`。

## 還原

`restore.sh` 停止 selah，以 dump 重新建立資料庫，以備份中的樂譜檔取代 volume 中的樂譜檔，再啟動 selah。最後它檢查 readiness 端點回 `200`，並執行 `selah check-storage`。任何一項失敗時，指令以非 0 的 exit code 結束。

還原要用做備份時的發行版。每季在另一台主機演練一次還原，確認備份能用。

1. 在新的主機上，下載並解開做備份時的發行版，再把密碼管理工具中的 `.env` 與 `google.env` 放進解開的目錄。把 `X.Y.Z` 換成做備份時的版本號。在原來的主機上還原時，跳過這一步。

   ```sh
   curl --fail --location --remote-name "https://github.com/saltchang/selah/releases/download/vX.Y.Z/selah-deploy-X.Y.Z.tar.gz"
   tar --extract --gzip --file selah-deploy-X.Y.Z.tar.gz
   ```

2. 在新的主機上解密並解開備份：

   ```sh
   gpg --decrypt selah-backup.tar.gpg | sudo tar --extract --directory /var/backups
   ```

3. 在發行版的目錄還原最新的 dump。要還原較早的 dump 時，在指令最後加上 dump 的路徑：

   ```sh
   cd selah-deploy-X.Y.Z
   sudo ./restore.sh /var/backups/selah
   ```

   輸出 `readiness: 200`，最後一行是 `restored` 開頭時，資料庫與樂譜檔已還原。輸出有 `missing` 開頭的行時，備份缺少這一行的樂譜檔，還原失敗；這時以另一份備份複本從第 2 步再做一次。

4. 管理者開啟 `https://<SELAH_DOMAIN>`，以 email 與密碼登入，確認「所有作品」的作品列表與樂譜檔都在。
