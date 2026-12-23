# 參考部署

維運者以 `deploy/` 的 Docker Compose 檔在一台主機上啟動 selah、它的 migration、PostgreSQL 與 Caddy。Caddy 終止 TLS，並把請求轉給 selah。

## Sub-features

- `deployment.install`：維運者照[自架指南](../self-hosting/README.md#安裝)設定 `.env` 並執行 `docker compose up`，readiness 端點經過 Caddy 回 `200`。
- `deployment.first-admin`：`selah create-admin` 在參考部署中印出設定連結，開頭是 `.env` 的 `SELAH_PUBLIC_URL`。
- `deployment.tls`：Caddy 與支援 `X25519MLKEM768` 的 client 協商出這個 key exchange。
- `deployment.migration-gate`：migration 的 container 失敗時，selah 不啟動。
- `deployment.role-passwords`：superuser、migration role 與 app role 各有自己的密碼。selah 的 container 只取得 app role 的密碼。
- `deployment.client-address`：Caddy 在 Docker 網路上有固定位址，selah 只相信這個位址送來的 `X-Forwarded-For`。Selah 以連線到 Caddy 的 client 位址計算登入的上限，client 自己送出的 `X-Forwarded-For` 不改變計數的對象。
- `deployment.own-proxy`：`.env` 沒有 `COMPOSE_PROFILES=caddy` 時，Docker Compose 不啟動 Caddy，selah 的 HTTP port 只對這台主機開放。
- `deployment.upgrade`：維運者照[自架指南](../self-hosting/README.md#升級)從上一個發行版升級，migration 成功，升級前的作品與樂譜檔仍可讀取。以 image 回退後再次升級時，TOTP 金鑰與第一次升級相同。
- `deployment.require-mfa`：`.env` 沒有 `SELAH_REQUIRE_MFA` 時，管理者與編輯者必須用 MFA。
- `deployment.backup`：`backup.sh` dump 資料庫，並複製備份還沒有的樂譜檔，保留最近 14 份 dump；最近 14 份備份都沒有的樂譜檔從備份刪除。
- `deployment.restore`：`restore.sh` 還原備份，再確認 readiness 端點回 `200` 與 `selah check-storage` 成功；備份缺少樂譜檔時，它以非 0 的 exit code 結束。

## How to get to it (user POV)

在放有 `compose.yaml` 與 `.env` 的目錄執行 `docker compose up --detach --wait`，再以瀏覽器開啟 `https://<SELAH_DOMAIN>`。

## Driving it with verify-selah

Preconditions:

- 主機有 Docker 與 Docker Compose 2，port 80、443、8080 與 9090 沒有被占用。
- `selah:dev` 是這個 commit 建置的 image：`docker build --tag selah:dev --file deploy/Dockerfile .`。
- 環境變數 `SELAH_IMAGE` 是 `selah:dev`。
- `deploy/.env` 是 `deploy/.env.example` 的複本，`SELAH_DOMAIN` 是 `localhost`，`POSTGRES_PASSWORD`、`SELAH_MIGRATOR_PASSWORD` 與 `SELAH_APP_PASSWORD` 各是一次 `openssl rand -hex 32` 的輸出。`SELAH_TOTP_KEY` 是 `docker run --rm selah:dev generate-key` 的輸出。`SELAH_REQUIRE_MFA` 是 `false`，因為 E2E 的管理者只以密碼登入。
- 沒有名為 `selah_postgres` 的舊 volume。有時先執行 `docker compose --file deploy/compose.yaml down --volumes`。

Scenario：

- **照自架指南安裝**：執行 `docker compose --file deploy/compose.yaml up --detach --wait`，再執行 `curl --silent --insecure --retry 30 --retry-all-errors --retry-delay 1 --output /dev/null --write-out '%{http_code}\n' https://localhost/health/ready`。輸出 `200`。
- **建立第一位管理者**：執行 `docker compose --file deploy/compose.yaml run --rm --no-deps -T selah create-admin --email guide@selah.test`。輸出的最後一列以 `https://localhost/setup-password#token=` 開頭。
- **App role 的密碼不能登入其他 role**：執行 `deploy/check-passwords.sh; echo "exit $?"`。輸出 `selah_app` 一列是 `accepted`，`selah_migrator` 與 `postgres` 兩列是 `rejected`；`exit` 後的數字是 0。
- **E2E 經過 Caddy**：執行 `docker compose --file deploy/compose.yaml --file deploy/compose.mailpit.yaml up --detach --wait` 加上測試用的 SMTP server，再執行 `docker compose --file deploy/compose.yaml exec -T postgres psql --quiet --username postgres --dbname selah < deploy/seed.sql`，再執行 `SELAH_URL=https://localhost pnpm e2e`。每個測試都通過，沒有測試被跳過。測試以 `selah create-admin` 印出的設定連結經過 Caddy 設定密碼並登入，也從 Mailpit 取出登入連結並登入。
- **以連線到 Caddy 的 client 計數**：在「E2E 經過 Caddy」的輸出中找 `Caddy counts Google sign-ins by the client that connects, whatever X-Forwarded-For it sends`。這個測試通過：同一個 client 送出不同的 `X-Forwarded-For`，第 21 次請求 `GET /api/v1/sign-in/google` 得到 `429`；從 Caddy 的 container 送出的請求仍得到 `303`；1 分鐘後同一個 client 又得到 `303`。
- **Key exchange**：在上一個 scenario 的輸出中找 `negotiates the X25519MLKEM768 key exchange with the reverse proxy`。這個測試通過。
- **預設要求 MFA**：刪除 `deploy/.env` 的 `SELAH_REQUIRE_MFA=false` 一行，再執行「E2E 經過 Caddy」的第一個指令。執行 `SELAH_URL=https://localhost SELAH_REQUIRE_MFA=true pnpm e2e`。`mfa.spec.ts` 的 6 個測試都通過。
- **Migration 失敗時 selah 不啟動**：執行 `docker compose --file deploy/compose.yaml rm --stop --force selah migrate`，再執行 `SELAH_MIGRATOR_PASSWORD=wrong docker compose --file deploy/compose.yaml up --detach --wait; echo "exit $?"`，最後執行 `docker compose --file deploy/compose.yaml ps --all --format '{{.Service}} {{.State}} {{.ExitCode}}'`。`exit` 後的數字不是 0；`migrate` 一列是 `exited` 與不是 0 的 exit code；`selah` 一列不是 `running`。
- **不啟動 Caddy**：執行 `docker compose --file deploy/compose.yaml rm --stop --force caddy`，刪除 `deploy/.env` 的 `COMPOSE_PROFILES=caddy` 一行，再執行 `docker compose --file deploy/compose.yaml up --detach --wait` 與 `docker ps --all --filter name=selah-caddy`。輸出沒有 container；`curl -sS http://127.0.0.1:8080/health/ready` 回 `{"checks":{"database":"pass"}}`。
- **升級、備份與還原的演練**：先執行 `docker rm --force oidc-mock` 與 `docker compose --file deploy/compose.yaml --file deploy/compose.mailpit.yaml down --volumes --remove-orphans`，再執行 `GITHUB_REPOSITORY=saltchang/selah deploy/drill.sh "$(mktemp -d)"; echo "exit $?"`。輸出依序有：演練起點的發行版的 `the administrator signed in` 與 `music work ... and its score file ... are readable`；升級後 `migrate` 一列是 `exited` 與 exit code 0，還有 `the administrator must set up MFA after the upgrade`，作品與樂譜檔仍可讀取；以 image 回退後作品與樂譜檔仍可讀取；再次升級時沒有 `the second upgrade changed the TOTP key`；還原後 `readiness: 200`、`every stored file is present and intact` 與 `restored` 開頭的一行，管理者能登入；再備份一次後 `the backup deleted the file that no dump names`；拿掉一個樂譜檔後 `missing` 開頭的一行與 `the restore failed and selah check-storage named the missing file`。`exit` 後的數字是 0。

## Gotchas

- CI 的 `image-check` job 執行這些 scenario，執行的時機見[CI 的檢查](../architecture/conventions/git.md#ci-的檢查)。順序是「不啟動 Caddy」在「Migration 失敗時 selah 不啟動」之前。
- 主機的其他網路已經使用 `172.31.81.0/29` 時，`docker compose up` 失敗，原因不在 feature。
- `SELAH_URL` 不是 `https` 開頭時，key exchange 與以 client 計數的測試在 CI 之外被跳過，`pnpm e2e` 仍然成功。確認輸出沒有 `skipped`。
- PostgreSQL 的 container 內，經過 socket 或 `127.0.0.1` 的連線不需要密碼。以這種連線手動檢查時，每個 role 都能登入，看起來像密碼沒有分開。`deploy/check-passwords.sh` 經過 host name `postgres` 連線。
- `SELAH_DOMAIN` 是 `localhost` 時，Caddy 以自己的憑證機構簽發憑證，所以 `curl` 需要 `--insecure`。
- 「Migration 失敗時 selah 不啟動」與「升級、備份與還原的演練」改變狀態，放在最後執行，演練在最後。之後以 `docker compose --file deploy/compose.yaml down --volumes` 清除。
- 沒有設定 `SELAH_IMAGE` 時，Docker Compose 拉取 `main` 的 image，scenario 測到的不是這個 commit。
- 演練從最新、不是 draft、沒有 Pre-release 標記，而且已附 `selah-deploy-*.tar.gz` 的發行版開始，就是 stable 版，所以 `gh` 要能讀 repo 的 Releases。還沒有 stable 版時，演練從最新的 Pre-release 開始。Release job 上傳參考部署之前，演練跳過該發行版。GHCR 的 `selah` package 不是 public 時，拉取發行版的 image 失敗，演練也失敗。
