# 自架指南

本指南給教會的維運者。它說明怎麼以參考部署在一台主機上安裝 selah。參考部署的內容與規則見[自架營運](../architecture/operations.md#發行與部署)。

## 安裝

主機需要：

- Docker Engine 與 Docker Compose 2。
- 一個 DNS 紀錄指向這台主機的網域。
- 對外開放的 TCP port 80、TCP port 443 與 UDP port 443。Caddy 以 port 80 與 443 取得憑證，以 UDP port 443 提供 HTTP/3。

步驟：

1. 把 repo 的 `deploy/` 目錄中的這 4 個檔案放到主機上的同一個目錄，並維持相對路徑：`compose.yaml`、`.env.example`、`Caddyfile` 與 `postgres/init.sh`。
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

4. 啟動 selah：

   ```sh
   docker compose up --detach --wait
   ```

   Migration 失敗時，selah 不啟動，指令以非 0 的 exit code 結束。

5. 確認 selah 能服務。把網域換成 `SELAH_DOMAIN` 的值：

   ```sh
   curl --silent --output /dev/null --write-out '%{http_code}\n' https://selah.example.org/health/ready
   ```

   輸出 `200` 時，selah 已啟動。Caddy 第一次啟動時要取得憑證，所以前 1 分鐘內指令可能失敗。

6. 建立第一位管理者。沒有登入的人讀不到曲庫，所以這一步之前沒有人能使用 selah：

   ```sh
   docker compose run --rm --no-deps -T selah create-admin --email <管理者的 email>
   ```

   這個指令印出一個設定連結，開頭是 `.env` 的 `SELAH_PUBLIC_URL`。設定連結只能用一次，30 分鐘後失效。管理者在瀏覽器開啟它，設定密碼，再以這個 email 與密碼登入。管理者忘記密碼時，對同一個 email 再執行一次：selah 移除這位管理者的密碼與登入工作階段，再印出新的設定連結。

PostgreSQL 只在第一次建立資料目錄時設定密碼。之後修改 `.env` 的密碼不會改變 PostgreSQL 中的密碼：修改 `SELAH_MIGRATOR_PASSWORD` 使 migration 失敗，修改 `SELAH_APP_PASSWORD` 使 selah 無法連線。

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
