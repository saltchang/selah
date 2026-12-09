# 自架營運

給教會的自架指南（`docs/self-hosting/`）依本文件撰寫。

## 發行與部署

本專案不營運任何 selah 部署。每間教會的維運者在自己的環境部署 selah，那個部署就是該教會的正式環境。本專案提供：

| 提供的內容        | 位置                                                               | 說明                                                                                                    |
| ----------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Container image   | `ghcr.io` 上本 repo 的 package                                     | 內含 API server、建置好的 web client 與 migration                                                       |
| 參考部署          | `deploy/` 的 Docker Compose 檔與設定範例；每個發行版也附上這兩個檔 | API server、執行一次的 migration、PostgreSQL 19，以及資料庫與樂譜檔的兩個 volume；選用的 Caddy 提供 TLS |
| 備份與還原 script | `deploy/`                                                          | 見[備份與還原](#備份與還原)                                                                             |
| 自架指南          | `docs/self-hosting/`                                               | 安裝、反向 proxy、升級、備份與還原                                                                      |
| Tauri App         | 每個發行版的安裝檔                                                 | 見[發版](#發版)                                                                                         |

規則：

1. 參考部署是本專案測試的部署方式：CI 以參考部署啟動 selah 並執行 E2E 測試。
2. 發行版附的 Compose 檔釘選同一個發行版的 image，所以維運者下載的檔案與 image 一致。
3. 維運者可以在任何能執行 OCI container 的平台部署，如 Kubernetes；這時依 [image 的介面](#image-的介面)部署。第 1 版不提供 Helm chart（[決定總表](decisions.md#產品範圍與部署)的「發行與部署」列）。
4. 參考部署的 TLS 反向 proxy 可以換成維運者自己的。反向 proxy 覆寫 API server 送出的[安全標頭](security.md#http-安全標頭)時，值不能比該表寬鬆。
5. 一個部署只執行一個 API server：rate limit 的計數在記憶體中。升級時新舊兩個 API server 可以短暫同時執行（[背景工作](architecture.md#背景工作)規則 4）。要長期執行第 2 個，先把 rate limit 移到 PostgreSQL。
6. PostgreSQL 可以是維運者既有的 server。selah 的兩個[資料庫 role](security.md#資料庫-role) 只需要存取 `selah` 資料庫；連線池的上限可設定。

### Image 的介面

| 項目         | 介面                                                                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 指令         | `selah serve` 啟動 API server；`selah migrate` 在每次升級時先執行一次；`selah create-admin` 印出管理者的設定連結；`selah generate-key` 產生 `auth.totp_key`；`selah check-storage` 檢查每個樂譜檔都在，且內容與 hash 相符 |
| Port         | 一個 HTTP port；另一個不對外公開的 metrics port                                                                                                                                                                           |
| Health check | [liveness 與 readiness 端點](#health-check)                                                                                                                                                                               |
| 設定         | `SELAH_` 開頭的環境變數、設定檔與 secret 檔（[設定](architecture.md#設定)）                                                                                                                                               |
| PostgreSQL   | 18 以上，不需要 extension 與 superuser                                                                                                                                                                                    |
| 樂譜檔儲存   | 一個可寫入的 volume，或一個 S3 相容的 bucket                                                                                                                                                                              |
| 外部服務     | 終止 TLS 的反向 proxy；SMTP 服務與 provider 可無                                                                                                                                                                          |
| 停止         | 收到終止訊號後完成進行中的請求（[可靠性](architecture.md#可靠性)）                                                                                                                                                        |

Image 規則：

1. Image 只有 binary 與 web client 檔案，沒有 shell 與套件管理工具（distroless）。所以維運者以 `selah` 的子指令檢查部署。
2. Container 以非 root 的身分執行，root 檔案系統唯讀；它只寫入樂譜檔的 volume 與暫存目錄。
3. Base image 以 digest 釘選。
4. 發行版的 image 支援 `linux/amd64` 與 `linux/arm64`。`main` 每個 commit 的 image 只有 `linux/amd64`，因為 amd64 的 CI runner 只能以 QEMU 模擬建置 arm64 的 binary，建置時間會增加數倍。

## 發版

1. selah 用 Semantic Versioning。`backend/` 與 `frontend/` 用同一個版本號。
2. release-please 依 Conventional Commits 維護一個 release PR，內容是下一個版本號與 `CHANGELOG.md`。有 repo 寫入權限的人合併 release PR 後，release workflow 打 tag，並建置、簽署與發布 image 與 Tauri App。
3. 每個發行版有 image tag `X.Y.Z`、`X.Y` 與 `X`。部署設定釘選 `X.Y.Z`。
4. Release notes 列出 migration、破壞性的 API 修改、支援的 PostgreSQL 主要版本、能直接升到這個發行版的最舊發行版，以及以 image 回退時能回到的最舊發行版。

## 升級與回退

### Migration

1. Migration 是嵌入 binary 的 SQL 檔，只往前，沒有 down script。
2. 只有 `selah migrate` 執行 migration，並以[資料庫的 migration role](security.md#資料庫-role) 連線。它用資料庫的 lock 保證同時只有一個在執行；每個 migration 一個 transaction。
3. `selah serve` 不改 schema。它啟動時確認自己發行版的 migration 都已套用；缺少時結束並寫出缺少的 migration。
4. Migration 用 expand and contract：一個發行版只新增資料表、欄位與 index；下一個發行版才刪除上一個發行版已不使用的部分。所以上一個發行版的 server 能在新的 schema 上執行。
5. 要改寫大量資料列的修改由背景工作分批執行，不放在 migration 中。刪除舊欄位的 migration 先確認這些背景工作已完成；未完成時 `selah migrate` 結束並寫出原因。

### 升級路徑

| 從    | 到                                             | 路徑                                       |
| ----- | ---------------------------------------------- | ------------------------------------------ |
| `1.x` | 較新的 `1.y`，中間沒有刪除欄位或資料表的發行版 | 直接升級，migration 依序執行               |
| `1.x` | 較新的 `1.y`，中間有刪除欄位或資料表的發行版   | 先升到那個發行版的前一個發行版，再繼續升級 |
| `1.x` | `2.0` 以上                                     | 先升到最後一個 `1.y`，再升到 `2.z`         |

升級的步驟：備份、驗證 image 簽章、改 image tag、啟動。API server 等 migration 成功後才啟動；維運者以 readiness 端點確認。

### 回退

| 情況                                                 | 做法                                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Migration 失敗                                       | 失敗的 transaction 已 rollback，新的 API server 不啟動。維運者改回上一個 image tag。 |
| 新的發行版有 bug，且 release notes 允許以 image 回退 | 維運者改回上一個 image tag。                                                         |
| Release notes 不允許以 image 回退                    | 維運者改回上一個 image tag，再用升級前的備份[還原](#備份與還原)。                    |

## 備份與還原

| 資料                      | 備份         | 說明                                           |
| ------------------------- | ------------ | ---------------------------------------------- |
| PostgreSQL 資料庫 `selah` | 是           | 所有結構化資料                                 |
| 樂譜檔與資源的檔案        | 是           | 檔案不會改變，每次只複製新檔案                 |
| 設定與 secret             | 由維運者保管 | 包含 `auth.totp_key`；指南建議存在密碼管理工具 |
| 裝置上的離線儲存          | 否           | 裝置重新下載                                   |

參考部署的備份：

1. `deploy/` 提供一支備份 script，維運者每天以排程執行。
2. Script 先以 PostgreSQL container 中的 `pg_dump` dump 資料庫，再複製樂譜檔。Server 延後刪除沒有人使用的檔案（[樂譜檔儲存](architecture.md#樂譜檔儲存)規則 7），所以 dump 中每一列的檔案都在複本中。
3. Script 保留最近 14 份每日 dump；教會刪除的檔案最多留在備份 14 天。
4. 指南請維運者把備份再複製到第二個地方，並加密。

參考部署的還原：

1. `deploy/` 提供一支還原 script。它停止 API server，重新建立資料庫並載入 dump，放回樂譜檔，再啟動 API server。
2. Image 必須是做備份時的發行版，`auth.totp_key` 必須是做備份時的 key。
3. 還原後檢查三件事：readiness 端點回 `200`；`selah check-storage` 成功；管理者登入，以服事模式開啟一份歌單。

自架指南請維運者每季演練一次還原。

## 可觀測性

### Log

API server 在 stdout 每行輸出一個 JSON 物件，由部署環境收集。

| 欄位                                      | 內容                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| `timestamp`、`level`、`target`、`message` | 時間（UTC）、層級、模組與事件                                                          |
| `request_id`                              | 每個請求一個；server 也放在回應標頭與 problem details 中，所以成員回報的錯誤能對到 log |
| `method`、`route`、`status`、`latency_ms` | access log；`route` 是 route 模板，不含 ID                                             |
| `member_id`、`client_type`                | 請求有登入工作階段時                                                                   |
| `job`、`attempt`                          | 背景工作事件                                                                           |
| `version`                                 | selah 的發行版                                                                         |
| `name`                                    | 事件所在 span 的名稱，例如 access log 的 `request`                                     |
| 其他欄位                                  | 事件自己的內容，例如設定錯誤的 `key` 與 `reason`                                       |

Log 不含的內容見[個人資料](security.md#個人資料)規則 1。

### Metrics

Metrics port 以 Prometheus 的格式提供：

| Metric                                       | 類型                                            | 用途                                                                    |
| -------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------- |
| `http_server_request_duration_seconds`       | histogram，依 `method`、`route`、`status_class` | 對照[後端回應時間](README.md#後端回應時間)的目標；bucket 包含每個目標值 |
| `http_server_active_requests`                | gauge                                           | 負載                                                                    |
| `selah_db_pool_connections`                  | gauge，依 `state`                               | 連線池是否用盡                                                          |
| `selah_jobs_pending`、`selah_job_runs_total` | gauge、counter，依 `job` 與 `result`            | 背景工作是否堆積或失敗                                                  |
| `selah_sign_in_failures_total`               | counter，依 `reason`                            | 猜密碼的跡象                                                            |
| `selah_score_files_bytes`                    | gauge                                           | 樂譜檔容量                                                              |
| `selah_build_info`                           | gauge，依 `version`、`commit`                   | 目前執行的發行版                                                        |

### Health check

| 端點                | 檢查                                                      | 回應                             |
| ------------------- | --------------------------------------------------------- | -------------------------------- |
| `GET /health/live`  | Process 能處理請求                                        | `200`                            |
| `GET /health/ready` | PostgreSQL 在 1 秒內回應，且本發行版的 migration 全部套用 | `200`，或 `503` 與失敗的檢查名稱 |

Health 端點不需要登入工作階段，只回傳檢查名稱與結果，不回傳版本號。Readiness 不檢查樂譜檔儲存，因為它失敗時只有樂譜檔的上傳與下載受影響（[可靠性](architecture.md#可靠性)）。
