# selah

一間教會的曲庫、歌單與看譜。設計文件在 [docs/architecture](docs/architecture/README.md)。

## 在本機啟動

需要 Docker 與 Docker Compose 2。在 repo 的根目錄執行：

```sh
docker compose --file deploy/compose.yaml up --build
```

這個指令建置 image，並啟動 selah 與 PostgreSQL。啟動後：

| 網址                               | 內容               |
| ---------------------------------- | ------------------ |
| http://127.0.0.1:8080              | Web client         |
| http://127.0.0.1:8080/health/ready | Readiness          |
| http://127.0.0.1:9090/metrics      | Prometheus metrics |

## 開發

工具的版本寫在 `.node-version`、`package.json` 的 `packageManager` 與 `rust-toolchain.toml`。

| 指令                                                                                     | 用途                                                   |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `pnpm install`                                                                           | 安裝前端的依賴                                         |
| `pnpm lint`、`pnpm format:check`、`pnpm typecheck`、`pnpm test`                          | 前端的檢查與測試                                       |
| `pnpm e2e`                                                                               | 對 `http://127.0.0.1:8080` 執行 Playwright 的 E2E 測試 |
| `cargo clippy --workspace --all-targets -- -D warnings`、`cargo nextest run --workspace` | 後端的檢查與測試                                       |
