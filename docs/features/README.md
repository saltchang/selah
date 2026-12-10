# Feature files

每個檔案描述 selah 的一項 feature，以及以 [verify-selah](../../.claude/skills/verify-selah/SKILL.md) skill 重跑的 scenario。

## 索引

- [web-client.md](web-client.md)：開啟 web client 的頁面，以及每個回應帶的 HTTP 安全標頭。
- [health-and-metrics.md](health-and-metrics.md)：`/health/live`、`/health/ready` 與 metrics port。
- [selah-serve.md](selah-serve.md)：`selah serve` 的設定、啟動時的 migration 檢查、log 與 graceful shutdown。
- [selah-migrate.md](selah-migrate.md)：`selah migrate` 套用 migration，以及 app role 的權限。
- [music-works.md](music-works.md)：作品列表頁、cursor 分頁、介面語系，以及 `GET /api/v1/music-works`。
- [reference-deployment.md](reference-deployment.md)：以 `deploy/` 的 Docker Compose 檔啟動 selah 與 Caddy，以及 migration 失敗時不啟動 selah。它的 scenario 需要 Docker，不用 verify-selah 的 Launch。

## 所有 scenario 需要的狀態

- verify-selah skill 的 Launch 已完成，`selah serve` 與它的 PostgreSQL 在執行中。
- HTTP port 是 `18080`，metrics port 是 `19090`。改用其他 port 時，scenario 的網址也改用同一個 port。

## 執行 scenario 的規則

- 在 worktree 的根目錄執行指令。
- `$STATE`、`$PG_BIN` 與 `$EVIDENCE` 的意思與 verify-selah skill 相同。
- 改變狀態的 scenario（停止 PostgreSQL、送出終止訊號）放在最後執行，或在執行後重新 Launch。
