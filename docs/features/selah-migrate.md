# selah migrate

維運者在每次升級時先執行 `selah migrate`。它以 migration role 套用這個發行版的 migration，再讓 app role 讀寫資料列。App role 不能修改 schema。

## Sub-features

- `migrate.apply`：`selah migrate` 以 `database.migration_url` 連線，套用缺少的 migration，log 寫出 `migrated`，exit code 是 0。
- `migrate.config-error`：沒有設定 `database.migration_url` 時，`selah migrate` 以 exit code 1 結束，log 寫出這個 key。
- `migrate.app-role`：`database.url` 的 role 能讀寫資料列；它建立或修改資料表時，PostgreSQL 拒絕。

## How to get to it (user POV)

在終端機執行 `selah migrate [--config <檔案>]`，或以 container image 執行 `migrate` 指令。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 是這個 commit 建置的 binary。
- verify-selah 的 Launch 已執行 `selah migrate`，並把 log 寫在 `$STATE/migrate.jsonl`。

Scenario：

- **套用 migration**：讀 `$STATE/migrate.jsonl`，再執行 `curl -sS http://127.0.0.1:18080/health/ready`。Log 的 `message` 是 `migrated`；readiness 回 `{"checks":{"database":"pass"}}`。
- **缺少 migration role 的 URL**：執行 `env -i PATH="$PATH" SELAH_DATABASE__URL=postgres://selah_app@127.0.0.1:15432/selah target/release/selah migrate; echo "exit $?"`。輸出一行 JSON，`level` 是 `ERROR`，`key` 是 `database.migration_url`；最後一行是 `exit 1`。
- **App role 不能修改 schema**：執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username selah_app --dbname selah --command 'CREATE TABLE extra (id int)'`，再以 `--command 'ALTER TABLE music_work ADD COLUMN extra int'` 執行一次。PostgreSQL 兩次都回 `permission denied` 或 `must be owner` 的錯誤。
- **App role 能讀資料列**：執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username selah_app --dbname selah --tuples-only --command 'SELECT count(*) FROM music_work'`。輸出 `5000`。

## Gotchas

- 以 superuser（如 `postgres`）執行 psql 時，修改 schema 會成功，scenario 看起來像 app role 有權限。確認 `--username` 是 `selah_app`。
- 環境中已有 `SELAH_` 開頭的變數時，它們會覆寫 scenario 的設定。以 `env -i` 執行可避免。
