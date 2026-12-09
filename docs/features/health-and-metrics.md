# Health check 與 metrics

維運者與 orchestrator 以 health check 判斷 selah 是否活著、是否能服務請求，並從另一個 port 讀取 Prometheus 格式的 metrics。

## Sub-features

- `health.live`：`GET /health/live` 在程序能回應時回 `200`。
- `health.ready`：`GET /health/ready` 檢查每個依賴。全部通過時回 `200`；任一項失敗時回 `503`，body 寫出每項檢查的名稱與結果。
- `metrics.endpoint`：metrics port 的 `/metrics` 以 Prometheus 的格式提供 `selah_build_info`、`http_server_request_duration_seconds` 與 `http_server_active_requests`。

## How to get to it (user POV)

- `http://127.0.0.1:18080/health/live` 與 `http://127.0.0.1:18080/health/ready`。
- `http://127.0.0.1:19090/metrics`。

## Driving it with verify-selah

Preconditions:

- PostgreSQL 在 `$STATE/pg` 執行中。

Scenario：

- **Liveness**：執行 `curl -sS -w ' %{http_code}\n' http://127.0.0.1:18080/health/live`。回 `200`。
- **Readiness 隨 PostgreSQL 改變**：依序執行下列步驟，每步之後執行 `curl -sS -w ' %{http_code} %{time_total}s\n' http://127.0.0.1:18080/health/ready`：
  1. 不做任何事。回 `{"checks":{"database":"pass"}} 200`。
  2. 以 `$PG_BIN/pg_ctl --pgdata "$STATE/pg" --mode fast stop` 停止 PostgreSQL。回 `{"checks":{"database":"fail"}} 503`，在 2 秒內回應。
  3. 以 `$PG_BIN/pg_ctl --pgdata "$STATE/pg" --log "$STATE/postgres.log" --wait start` 啟動 PostgreSQL。回 `{"checks":{"database":"pass"}} 200`。
- **Metrics**：先執行一次 `curl -sS http://127.0.0.1:18080/health/live`，再執行 `curl -sS http://127.0.0.1:19090/metrics`。輸出有 `selah_build_info{version="...",commit="<git rev-parse HEAD>"} 1`，以及 `route="/health/live"` 的 `http_server_request_duration_seconds_bucket`。

## Gotchas

- 建置時沒有設定 `SELAH_COMMIT` 時，`commit` 是 `unknown`，Metrics scenario 失敗，原因不在 feature。
- PostgreSQL 停止後，步驟 3 前已有的連線仍在 pool 裡。只看步驟 3 的 `200` 無法證明 selah 重新連線；要先看到步驟 2 的 `503`。
