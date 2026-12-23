# selah

一間教會的曲庫、歌單與看譜。設計文件在 [docs/architecture](docs/architecture/README.md)。

> [!WARNING]
> 這個版本的部署不可放真實資料。設計規定管理者必須用 MFA（[帳號](docs/architecture/security.md#帳號)），這個版本不要求管理者使用 MFA。

## 在本機啟動

需要 Docker 與 Docker Compose 2。在 repo 的根目錄執行：

```sh
export SELAH_IMAGE=selah:dev POSTGRES_PASSWORD=postgres SELAH_MIGRATOR_PASSWORD=migrator SELAH_APP_PASSWORD=app
export SELAH_TOTP_KEY=0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f
docker build --tag selah:dev --file deploy/Dockerfile .
docker compose --file deploy/compose.yaml up
```

前 2 個指令設定本節每個 `docker compose` 指令都需要的環境變數。這些值只用於本機。`SELAH_TOTP_KEY` 是 [TOTP 金鑰](docs/self-hosting/README.md#totp-金鑰)。第 3 個指令建置 image。第 4 個指令以[參考部署](docs/self-hosting/README.md)的 Compose 檔啟動 PostgreSQL，以 `selah migrate` 套用 migration，再啟動 selah。沒有 `deploy/.env` 時，它不啟動 Caddy。PostgreSQL 第一次建立資料目錄時，建立 migration role 與 app role，並設定這 3 個密碼。沒有這兩個 role 或密碼不同的舊 volume 使 `selah migrate` 失敗，先以 `docker compose --file deploy/compose.yaml down --volumes` 刪除它。

要在曲庫放規模上限的資料（5,000 筆作品），執行：

```sh
docker compose --file deploy/compose.yaml exec -T postgres psql --username postgres --dbname selah < deploy/seed.sql
```

啟動後：

| 網址 | 內容 |
| --- | --- |
| http://localhost:8080 | Web client |
| http://localhost:8080/health/ready | Readiness |
| http://127.0.0.1:9090/metrics | Prometheus metrics |

### 建立管理者

沒有登入的人讀不到曲庫。selah 啟動後，執行：

```sh
docker compose --file deploy/compose.yaml run --rm --no-deps -T selah create-admin --email <管理者的 email>
```

這個指令印出一個設定連結。設定連結只能用一次，30 分鐘後失效。在瀏覽器開啟它，設定密碼，再以這個 email 與密碼登入。對同一個 email 再執行一次時，selah 移除這位管理者的密碼、passkey、TOTP、復原碼與登入工作階段，再印出新的設定連結。

設定連結的開頭是設定 `http.public_url` 的值。沒有 `deploy/.env` 時，`deploy/compose.yaml` 把它設為 `http://localhost:8080`。Passkey 不能屬於 IP 位址，所以在 `localhost` 開啟 web client，不在 `127.0.0.1` 開啟。

## 開發

工具的版本寫在 `.node-version`、`package.json` 的 `packageManager` 與 `rust-toolchain.toml`。

| 指令 | 用途 |
| --- | --- |
| `pnpm install` | 安裝前端的依賴與 pre-commit hook |
| `pnpm lint`、`pnpm lint:layers`、`pnpm format:check`、`pnpm typecheck`、`pnpm test` | 前端的檢查、分層檢查與含 coverage 的測試 |
| `pnpm e2e` | 對 `http://localhost:8080` 執行 Playwright 的 E2E 測試；`SELAH_URL` 可改成其他網址。測試在 `deploy/compose.yaml` 的部署中執行 `selah create-admin`，建立 `e2e@selah.test` 與 `e2e-identity@selah.test` 兩位管理者 |
| `cargo clippy --workspace --all-targets -- -D warnings` | 後端的檢查 |
| `cargo llvm-cov nextest --workspace` | 後端的測試與 coverage |
