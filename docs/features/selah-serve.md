# selah serve

維運者以 `selah serve` 啟動 selah。它從檔案與環境變數讀取設定，每行 log 寫一個 JSON 物件到 stdout，收到終止訊號時完成進行中的請求才結束。

## Sub-features

- `serve.config-error`：缺少必填值或值無效時，`selah serve` 以非 0 的 exit code 結束，log 寫出是哪個 key。
- `serve.config-precedence`：環境變數覆寫設定檔；`SELAH_<KEY>_FILE` 從檔案讀取 secret。
- `serve.log`：stdout 的每行是一個 JSON 物件，欄位與 `docs/architecture/operations.md` 的「Log」表相同。
- `serve.trusted-proxies`：`http.trusted_proxies`（`SELAH_HTTP__TRUSTED_PROXIES`，例如 `[172.31.81.2]`）列出反向 proxy 的位址。預設是空的，server 以連線對端的位址作為登入上限的 client IP，不採用任何請求標頭。
- `serve.migration-check`：PostgreSQL 缺少這個發行版的 migration 時，`selah serve` 以非 0 的 exit code 結束，log 寫出缺少的 migration。
- `serve.graceful-shutdown`：收到 `SIGTERM` 後不再接受新連線，完成進行中的請求才結束。

## How to get to it (user POV)

在終端機執行 `selah serve [--config <檔案>]`，或啟動 container image。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 是這個 commit 建置的 binary。

Scenario：

- **缺少必填值**：執行 `env -i PATH="$PATH" SELAH_AUTH__TOTP_KEY="$(target/release/selah generate-key)" SELAH_HTTP__ADDR=127.0.0.1:18081 SELAH_METRICS__ADDR=127.0.0.1:19091 target/release/selah serve; echo "exit $?"`。輸出一行 JSON，`level` 是 `ERROR`，`key` 是 `database.url`；最後一行是 `exit 1`。
- **無效的值**：執行 `env -i PATH="$PATH" SELAH_AUTH__TOTP_KEY="$(target/release/selah generate-key)" SELAH_DATABASE__URL=postgres://selah@127.0.0.1:1/selah SELAH_HTTP__ADDR=not-an-address target/release/selah serve; echo "exit $?"`。`key` 是 `http.addr`；最後一行是 `exit 1`。
- **缺少 migration**：執行 `$PG_BIN/createdb --host 127.0.0.1 --port 15432 --username postgres empty`，再執行 `env -i PATH="$PATH" SELAH_AUTH__TOTP_KEY="$(target/release/selah generate-key)" SELAH_DATABASE__URL=postgres://postgres@127.0.0.1:15432/empty SELAH_HTTP__ADDR=127.0.0.1:18081 SELAH_METRICS__ADDR=127.0.0.1:19091 target/release/selah serve; echo "exit $?"`。Log 有一行 `level` 是 `ERROR`，`missing` 列出 `1_library`；最後一行是 `exit 1`。
- **JSON log**：對 `http://localhost:18080/health/live` 發一個請求，再讀 `$STATE/selah.jsonl`。每行都能以 `jq -c .` 解析。請求的那行有 `timestamp`、`level`、`target`、`message`、`version`、`request_id`、`method`、`route`、`status` 與 `latency_ms`。
- **Graceful shutdown**：以 `SELAH_WEB__DIR` 指向一個目錄啟動第二個 `selah serve`，在目錄中放一個大檔案，再用 `curl --limit-rate 1M` 下載它。下載進行中執行 `kill -TERM <pid>`。下載的檔案大小與原檔相同。程序送出整個回應後才結束，exit code 是 0。Log 依序有 `shutting down after the requests in progress` 與 `stopped`。

## Gotchas

- 環境中已有 `SELAH_` 開頭的變數時，它們會覆寫 scenario 的設定，結果不同。以 `env -i` 執行可避免。
- 第二個 `selah serve` 與第一個用同一個 port 時，它因 port 被占用而結束，看起來像設定錯誤。
- 檔案太小時，下載在送出訊號前就結束，Graceful shutdown scenario 通過但沒有證明任何事。先確認送出訊號時 `curl` 仍在下載。
