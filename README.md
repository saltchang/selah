# selah

一間教會的曲庫、歌單與看譜。設計文件在 [docs/architecture](docs/architecture/README.md)。

## 在本機啟動

需要 Docker 與 Docker Compose 2。在 repo 的根目錄執行：

```sh
export SELAH_IMAGE=selah:dev POSTGRES_PASSWORD=postgres SELAH_MIGRATOR_PASSWORD=migrator SELAH_APP_PASSWORD=app
docker build --tag selah:dev --file deploy/Dockerfile .
docker compose --file deploy/compose.yaml up
```

第 1 個指令設定本節每個 `docker compose` 指令都需要的 4 個環境變數：image，以及 PostgreSQL 的 superuser、migration role 與 app role 的密碼。第 2 個指令建置 image。第 3 個指令以[參考部署](docs/self-hosting/README.md)的 Compose 檔啟動 PostgreSQL，以 `selah migrate` 套用 migration，再啟動 selah。沒有 `deploy/.env` 時，它不啟動 Caddy。PostgreSQL 第一次建立資料目錄時，建立 migration role 與 app role，並設定這 3 個密碼。沒有這兩個 role 或密碼不同的舊 volume 使 `selah migrate` 失敗，先以 `docker compose --file deploy/compose.yaml down --volumes` 刪除它。

要在曲庫放規模上限的資料（5,000 筆作品），執行：

```sh
docker compose --file deploy/compose.yaml exec -T postgres psql --username postgres --dbname selah < deploy/seed.sql
```

啟動後：

| 網址 | 內容 |
| --- | --- |
| http://127.0.0.1:8080 | Web client |
| http://127.0.0.1:8080/health/ready | Readiness |
| http://127.0.0.1:9090/metrics | Prometheus metrics |

## 開發

工具的版本寫在 `.node-version`、`package.json` 的 `packageManager` 與 `rust-toolchain.toml`。

| 指令 | 用途 |
| --- | --- |
| `pnpm install` | 安裝前端的依賴與 pre-commit hook |
| `pnpm lint`、`pnpm lint:layers`、`pnpm format:check`、`pnpm typecheck`、`pnpm test` | 前端的檢查、分層檢查與含 coverage 的測試 |
| `pnpm e2e` | 對 `http://127.0.0.1:8080` 執行 Playwright 的 E2E 測試；`SELAH_URL` 可改成其他網址 |
| `cargo clippy --workspace --all-targets -- -D warnings` | 後端的檢查 |
| `cargo llvm-cov nextest --workspace` | 後端的測試與 coverage |
