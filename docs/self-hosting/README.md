# 自架指南

本指南給教會的維運者。它說明怎麼以參考部署在一台主機上安裝 selah。參考部署的內容與規則見[自架營運](../architecture/operations.md#發行與部署)。

## 安裝

主機需要：

- Docker Engine 與 Docker Compose 2。
- 一個 DNS 紀錄指向這台主機的網域。
- 對外開放的 TCP port 80、TCP port 443 與 UDP port 443。Caddy 以 port 80 與 443 取得憑證，以 UDP port 443 提供 HTTP/3。

步驟：

1. 從 repo 的 [Releases](https://github.com/saltchang/selah/releases) 下載發行版附的 `selah-deploy-X.Y.Z.tar.gz`，在主機上解開，再進入解開的目錄。這個目錄有 `compose.yaml`、`.env.example`、`Caddyfile`、`postgres/init.sh` 與 `verify-release.sh`；`compose.yaml` 釘選同一個發行版的 image。

   ```sh
   tar --extract --gzip --file selah-deploy-X.Y.Z.tar.gz
   cd selah-deploy-X.Y.Z
   ```

2. 在這個目錄把設定範例複製成 `.env`：

   ```sh
   cp .env.example .env
   ```

3. 在 `.env` 設定這 4 個值：

   | 設定 | 值 |
   | --- | --- |
   | `SELAH_DOMAIN` | 成員開啟的網域，如 `selah.example.org` |
   | `POSTGRES_PASSWORD` | PostgreSQL 的 superuser 的密碼 |
   | `SELAH_MIGRATOR_PASSWORD` | Migration role 的密碼 |
   | `SELAH_APP_PASSWORD` | App role 的密碼 |

   3 個密碼各用不同的值，只用英文字母與數字。`openssl rand -hex 32` 產生一個。

4. 驗證 image 來自本 repo 的 CI。這個指令需要 [cosign](https://docs.sigstore.dev/cosign/system_config/installation/) 3 以上與登入 GitHub 的 [gh](https://cli.github.com/)，並印出簽章、build provenance 與 SBOM 各自的驗證結果。任何一項失敗時，指令以非 0 的 exit code 結束；這時不要啟動這個 image。

   ```sh
   ./verify-release.sh X.Y.Z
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

   這個指令印出一個設定連結，開頭是 `.env` 的 `SELAH_PUBLIC_URL`。設定連結只能用一次，30 分鐘後失效。管理者在瀏覽器開啟它，設定密碼，再以這個 email 與密碼登入。管理者忘記密碼時，對同一個 email 再執行一次：selah 移除這位管理者的密碼與登入工作階段，再印出新的設定連結。

PostgreSQL 只在第一次建立資料目錄時設定密碼。之後修改 `.env` 的密碼不會改變 PostgreSQL 中的密碼：修改 `SELAH_MIGRATOR_PASSWORD` 使 migration 失敗，修改 `SELAH_APP_PASSWORD` 使 selah 無法連線。

## Google 登入

成員能以 Google 帳號登入。Google 帳號的 email 必須和一位成員的 email 相同；selah 不以 Google 帳號建立成員。

1. 在 [Google Cloud console](https://console.cloud.google.com/) 選一個 project，在「Google Auth Platform」設定 OAuth 同意畫面。Scope 只需要 `openid` 與 `email`。
2. 在「Clients」建立一個 OAuth client，類型選「Web application」。
3. 在 client 的「Authorized redirect URIs」加入 `<SELAH_PUBLIC_URL>/api/v1/sign-in/google/callback`，如 `https://selah.example.org/api/v1/sign-in/google/callback`。這個 URL 必須和 `.env` 的 `SELAH_PUBLIC_URL` 一致。
4. 在 `compose.yaml` 的目錄建立 `google.env`，寫入 client 的 ID 與 secret：

   ```sh
   SELAH_AUTH__GOOGLE__CLIENT_ID=<client ID>
   SELAH_AUTH__GOOGLE__CLIENT_SECRET=<client secret>
   ```

   以 `chmod 600 google.env` 讓其他使用者讀不到 client secret。

5. 重新建立 selah 的 container：

   ```sh
   docker compose up --detach --wait
   ```

6. 開啟登入頁，確認頁面有「以 Google 登入」。以一位成員的 Google 帳號登入，selah 顯示作品列表。

要關閉 Google 登入，刪除 `google.env` 並重新建立 selah 的 container；登入頁就不再顯示「以 Google 登入」。selah 連不上 Google 時，只有 Google 登入失敗，密碼登入照常運作。

## 反向 proxy

參考部署的 Caddy 終止 TLS，並把請求轉給 selah。Caddy 的預設設定就符合 selah 的 [TLS 規則](../architecture/security.md#後量子密碼)，所以 `Caddyfile` 不需要修改。

要改用自己的反向 proxy：

1. 已經安裝時，先停止並刪除 Caddy 的 container：

   ```sh
   docker compose rm --stop --force caddy
   ```

2. 刪除 `.env` 的 `COMPOSE_PROFILES=caddy` 一行。Docker Compose 就不再啟動 Caddy。
3. 讓反向 proxy 把請求轉給 `127.0.0.1:8080`。selah 的 HTTP port 只對這台主機開放。成員開啟的網址不是 `https://<SELAH_DOMAIN>` 時，把 `.env` 的 `SELAH_PUBLIC_URL` 改成該網址。
4. 反向 proxy 的 TLS 設定遵守[後量子密碼](../architecture/security.md#後量子密碼)的規則 1。
5. 反向 proxy 覆寫 selah 送出的標頭時，遵守[發行與部署](../architecture/operations.md#發行與部署)的規則 4。
