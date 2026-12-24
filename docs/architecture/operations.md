# 自架營運

給教會的自架指南（`docs/self-hosting/`）依本文件撰寫。

## 發行與部署

本專案不營運任何 selah 部署。每間教會的維運者在自己的環境部署 selah，那個部署就是該教會的正式環境。本專案提供：

| 提供的內容 | 位置 | 說明 |
| --- | --- | --- |
| Container image | `ghcr.io` 上本 repo 的 package | 內含 API server、建置好的 web client 與 migration |
| 參考部署 | `deploy/` 的 Docker Compose 檔、設定範例，以及 Compose 檔掛載的 Caddy 設定與 PostgreSQL 初始化 script；每個發行版也附上這些檔 | API server、執行一次的 migration、PostgreSQL 19，以及資料庫與樂譜檔的兩個 volume；選用的 Caddy 提供 TLS |
| 備份與還原 script | `deploy/` | 見[備份與還原](#備份與還原) |
| 自架指南 | `docs/self-hosting/` | 安裝、反向 proxy、升級、備份與還原 |
| Tauri App | 每個發行版的安裝檔 | 見[發版](#發版) |

規則：

1. 參考部署是本專案測試的部署方式：CI 以參考部署啟動 selah 並執行 E2E 測試。
2. 發行版附的 Compose 檔釘選同一個發行版的 image，所以維運者下載的檔案與 image 一致。
3. 維運者可以在任何能執行 OCI container 的平台部署，如 Kubernetes；這時依 [image 的介面](#image-的介面)部署。第 1 版不提供 Helm chart（[決定總表](decisions.md#產品範圍與部署)的「發行與部署」列）。
4. 參考部署的 TLS 反向 proxy 可以換成維運者自己的。反向 proxy 覆寫 API server 送出的[安全標頭](security.md#http-安全標頭)時，值不能比該表寬鬆。
5. 一個部署只執行一個 API server：rate limit 的計數在記憶體中。升級時新舊兩個 API server 可以短暫同時執行（[背景工作](architecture.md#背景工作)規則 4）。要長期執行第 2 個，先把 rate limit 移到 PostgreSQL。
6. PostgreSQL 可以是維運者既有的 server。selah 的兩個[資料庫 role](security.md#資料庫-role) 只需要存取 `selah` 資料庫；連線池的上限可設定。

### Image 的介面

| 項目 | 介面 |
| --- | --- |
| 指令 | `selah serve` 啟動 API server；`selah migrate` 在每次升級時先執行一次；`selah create-admin` 印出管理者的設定連結；`selah generate-key` 產生 `auth.totp_key`；`selah check-storage` 檢查每個樂譜檔都在，且內容與 hash 相符 |
| Port | 一個 HTTP port；另一個不對外公開的 metrics port |
| Health check | [liveness 與 readiness 端點](#health-check) |
| 設定 | `SELAH_` 開頭的環境變數、設定檔與 secret 檔（[設定](architecture.md#設定)） |
| PostgreSQL | 18 以上，不需要 extension 與 superuser |
| 樂譜檔儲存 | 一個可寫入的 volume，或一個 S3 相容的 bucket |
| 外部服務 | 終止 TLS 的反向 proxy；SMTP 服務與 provider 可無 |
| 停止 | 收到終止訊號後完成進行中的請求（[可靠性](architecture.md#可靠性)） |

Image 規則：

1. Image 只有 binary 與 web client 檔案，沒有 shell 與套件管理工具（distroless）。所以維運者以 `selah` 的子指令檢查部署。
2. Container 以非 root 的身分執行，root 檔案系統唯讀；它只寫入樂譜檔的 volume 與暫存目錄。
3. Base image 以 digest 釘選。
4. 每個 image 支援 `linux/amd64` 與 `linux/arm64`，`main` 每個 commit 的 image 也是，因為發版只為 `main` 已建置的 image 加上版本 tag。CI 在每個平台的 runner 上建置該平台的 image，不以 QEMU 模擬，所以 arm64 的建置與 amd64 同時進行，時間相近。

### `main` 的自動部署

開發者的 dev 環境部署 `main` 的每個 commit，所以開發者在合併 PR 後 10 分鐘內能驗收變更。Dev 環境不在本 repo，本 repo 不記錄它的網域、設定與部署方式；本節只寫兩邊的約定。

| 項目 | 約定 |
| --- | --- |
| Image | CI 在 `main` 的每個 commit 發布 `ghcr.io/saltchang/selah:<commit>`，並把 `main` tag 移到這個 image；image 的 label `org.opencontainers.image.revision` 是 commit |
| 部署方式 | 拉取式：部署端主動取得新的 image。GitHub 不連進部署環境，也不用 self-hosted runner |
| 回報 | 部署端為每次部署建立一個 GitHub Deployment，`ref` 是 commit，`environment` 是 `dev`；部署端在叢集內讀 metrics port 的 `selah_build_info`，確認 `commit` 與 Deployment 的 `ref` 相同後，再為它建立 state 為 `success` 的 Deployment status，`description` 是 `main` tag 指向的 digest（`sha256:` 開頭）。發布的 image 是多個 manifest 的 index，所以這個 digest 是 index 的 digest，即拉取後 `RepoDigests` 中的 digest，不是 image ID |
| 確認 | Dev 環境的 Deployment status 觸發 `deploy` workflow，所以 runner 不等待 image 與回報。Workflow 確認回報的 state 是 `success`，而且 digest 與這個 commit 的 image 相同，否則失敗。成功時，job summary 顯示從合併到 dev 環境能服務的時間，用來量測 10 分鐘的目標，超過也不讓 workflow 失敗。`s10x ship` 不在 runner 上，而以 `deploy/dev-deploy-result.sh` 等這個 run 的結果 |
| 部署後的檢查 | `deploy` workflow 確認 digest 後，以 dev environment 的 secret `BASE_URL` 作為 `SMOKE_URL` 執行 `deploy/smoke.sh`，它呼叫 readiness 端點，回 `200` 時以 0 結束，否則 workflow 失敗。Job 使用 dev environment 但不建立 Deployment（`deployment: false`），所以 dev environment 不能設自訂的 deployment protection rule。版本由部署端回報前在叢集內確認，所以 metrics port 不對叢集外開放。設了 `SMOKE_METRICS_URL` 時，smoke 指令另外讀 `selah_build_info` 的 `commit`，與 `SMOKE_COMMIT`（預設是 `main` 的最新 commit）不同時以 1 結束；CI 的 `image-check` job 以這個方式檢查 |

部署端的參考做法：

1. 每分鐘讀 `main` tag 的 digest。Digest 與執行中的相同時，結束這一輪。
2. 拉取 image，從 label 讀出 commit。
3. 以新的 image 重新啟動 selah，等 readiness 端點回 `200`，再從叢集內讀 metrics port 的 `selah_build_info`，確認 `commit` 與 label 的 commit 相同。
4. 建立 Deployment 與它的 Deployment status。Deployment 的 `required_contexts` 是空的，`auto_merge` 是 `false`，所以 GitHub 不檢查 commit 的狀態。Readiness 失敗或 commit 不同時，Deployment status 的 state 是 `failure`。
5. 部署端的 token 只有本 repo 的 Deployments 寫入權限與 packages 讀取權限。

### Storybook 的 image

Dev 環境另外提供 `main` 的 Storybook，讓開發者不在本機建置就能看元件與 design token。本 repo 只發布 image，檔案不記錄 dev 環境提供它的網域與設定。Repo 的 Actions 變數 `STORYBOOK_URL` 是它的網址，PR 的「外觀改變」區塊以它建立 story 的連結。沒有這個變數時，區塊只列出 story ID。

| 項目 | 約定 |
| --- | --- |
| Image | CI 的 `publish-storybook` job 在 `main` 的每個 commit 發布 `ghcr.io/saltchang/selah-storybook:<commit>`，並把 `main` tag 移到這個 image；job summary 顯示它的 digest；image 的 label `org.opencontainers.image.revision` 是 commit |
| 內容 | 只有 Storybook 的靜態檔與 nginx（`deploy/storybook.Dockerfile`） |
| Port | HTTP port `8080`；container 以非 root 的身分執行，root 檔案系統可以唯讀，但 `/tmp` 要可寫入 |
| 發行版 | 不屬於發行版：發版不為它加上版本 tag、不簽署，也不附在 GitHub Release；教會的維運者不部署它 |
| 可見度 | 新的 package 預設是 private。Repo owner 在 `publish-storybook` 第一次執行後，把 `selah-storybook` package 的可見度改為 public，部署端就不需要登入 |

部署端的參考做法：

1. 每分鐘讀 `selah-storybook` 的 `main` tag 的 digest。Digest 與執行中的相同時，結束這一輪。
2. 以新的 image 重新啟動 Storybook 的 container，等 `/` 回 `200`。
3. 以 dev 環境自己的網域提供 port `8080`。

Storybook 的部署不建立 GitHub Deployment，`deploy` workflow 也不等它，因為它不影響 selah 的驗收。

## 發版

1. selah 用 Semantic Versioning。`backend/` 與 `frontend/` 用同一個版本號，格式一律是 `X.Y.Z`，不帶 `-beta.N`。Pre-release 標記只代表 beta channel，0.x 的 stable 版也是一般發行版（[beta 與 stable](#beta-與-stable)）。
2. CI 為 `main` 的每個 commit 建置並發布 image，並以 Sigstore attest 它的 SLSA build provenance（[`main` 的自動部署](#main-的自動部署)）。
3. GHCR 上的 `selah` package 是公開的，維運者與 CI 的 `verify-release` job 不登入就能拉取 image。新的 package 預設是 private，所以 repo owner 在第一次發版前，於 package 的設定把可見度改為 public。
4. release-please 依 Conventional Commits 維護一個 release PR，內容是下一個版本號與 `CHANGELOG.md`。CI 以 `GITHUB_TOKEN` 更新 release PR。GitHub 為這個更新建立 `pull_request` 的 CI run，但這個 run 等維護者核准後才執行，所以 release PR 的 required check 不會自動執行。Release PR 在每次合併進 `main` 後都會更新，所以 CI 不在每次更新後執行這些檢查。
5. 維護者決定發版時，在 release PR 的 merge box 按 Approve workflows to run，核准最新一次更新的 CI run。這個 run 與 `main` 比較，判斷哪些 job 執行；release PR 修改 `Cargo.toml` 與 `Cargo.lock`，所以第一次核准的 run 執行 `backend-check`、`image-check` 與 `security-check`。之後核准的 run 只執行輸入與上一次通過時不同的 job。
6. [六個 required check](conventions/git.md#ci-的檢查)都通過後，有 repo 寫入權限的人合併 release PR。合併後，release-please 打 tag，並建立 draft 的發行版。CI 先發布這個 commit 的 image，再以 cosign keyless 簽署它，並以 Syft 產生 CycloneDX SBOM 並 attest 到 image。
7. 簽署與 attest 之後，CI 才為同一個 image 加上版本 tag，所以版本 tag 存在就代表 image 已簽署。CI 不重新建置，所以發行版的 image digest 與 `main` 上建置的相同。最後 CI 在發行版附上 SBOM 與參考部署的檔案，並公開發行版，標為 Pre-release。另一個 job 在沒有建置與簽署的 runner 上，以維運者的方式驗證簽章、SBOM 與 build provenance。
8. Sigstore 暫時失敗時，例如 `rekor.sigstore.dev` 回 `500`，`release` job 在簽署或 attest 的步驟失敗。維護者先在 <https://status.sigstore.dev/> 確認事故，再於 CI run 的頁面重跑失敗的 job。重跑的 job 使用 `release-please` job 已有的輸出，所以不再打 tag 或建立發行版。重跑的 `release` job 跳過前一次 attempt 已完成的簽署與 attest，版本 tag 每次都指向同一個 digest。
9. 每個 channel 的 image tag 見 [beta 與 stable](#beta-與-stable)。發行版附的 Compose 檔以 `X.Y.Z` 與 digest 釘選 image。本專案不提供 `latest` tag。
10. Release notes 有 `CHANGELOG.md` 中這個發行版的內容，包括破壞性的修改。CI 另外加上新增的 migration、支援的 PostgreSQL 主要版本、能直接升到這個發行版的最舊發行版，以及以 image 回退時能回到的最舊發行版。後兩者是最近一個刪除資料表或欄位的發行版的前一個發行版（[升級路徑](#升級路徑)），而且不早於上一個主要版本的最後一個發行版。
11. Tauri App 的安裝檔在發版時建置與簽署。

### Beta 與 stable

每個發行版先在 beta channel。維護者在 beta 環境驗收後，把同一個 image digest promote 到 stable channel，所以教會只拿到驗收過的版本。

| Channel | Image tag | GitHub Release | 誰使用 |
| --- | --- | --- | --- |
| beta | `beta` 與 `X.Y.Z` | 標為 Pre-release | 維護者的 beta 環境 |
| stable | `stable`、`X.Y`、`X` 與 `X.Y.Z` | 標為 Latest，沒有 Pre-release 標記 | 教會 |

步驟：

1. 維護者執行 `deploy-beta` workflow，輸入版本號。CI 建立一筆 GitHub Deployment：`environment` 是 `beta`，`ref` 是 `vX.Y.Z`，`payload` 是 `version` 與 `X.Y.Z` tag 指向的 `digest`。
2. Beta 環境部署這個 digest 的 image，並為 Deployment 建立 Deployment status。這個 status 觸發 `deploy` workflow。Workflow 確認 state 是 `success`、`description` 與 `X.Y.Z` 的 digest 相同，再以 beta environment 的 secret `BASE_URL` 執行 `deploy/smoke.sh`，做法與 [dev 環境](#main-的自動部署)相同。
3. 維護者在 beta 環境驗收後，執行 `promote` workflow，輸入版本號。`deploy/promote-check.sh` 先確認兩件事，任一不成立時 workflow 寫出原因並失敗：
   - 這個版本有一筆 `beta` 的 Deployment，它有 state 為 `success`、`description` 為該版本 digest 的 Deployment status；
   - 這個版本不比目前的 stable 版舊。Stable 版是不是 draft、也沒有 Pre-release 標記的發行版中版本號最大的一個。
4. 通過後，CI 以 `deploy/verify-release.sh X.Y.Z` 驗證該版本，再以 `docker buildx imagetools create` 把 `stable`、`X.Y` 與 `X` 改指到該版本的 digest，不重新建置。接著 CI 取消該發行版的 Pre-release 標記，並設為 Latest。
5. 最後 CI 以 `deploy/verify-release.sh stable` 驗證。Cosign 的簽章與 SBOM 的 attestation 綁在 digest 上，所以 `stable` tag 沿用 `X.Y.Z` 的簽章。

Beta 環境不在本 repo。兩邊的約定與 [dev 環境](#main-的自動部署)相同，只有下列不同：

| 項目 | 約定 |
| --- | --- |
| 部署的對象 | 部署端讀 `environment` 為 `beta` 的最新 Deployment，拉取 `ghcr.io/saltchang/selah@<payload.digest>`，不讀 `main` tag |
| 回報 | 部署端為 CI 建立的那筆 Deployment 建立 Deployment status，不另外建立 Deployment；確認版本時比對 `selah_build_info` 的 `commit` 與 Deployment 的 `sha`；`description` 是 `payload.digest` |
| Secret | Beta environment 有自己的 `BASE_URL` |

## 升級與回退

### Migration

1. Migration 是嵌入 binary 的 SQL 檔，只往前，沒有 down script。
2. 只有 `selah migrate` 執行 migration，並以[資料庫的 migration role](security.md#資料庫-role) 連線。它用資料庫的 lock 保證同時只有一個在執行；每個 migration 一個 transaction。
3. `selah serve` 不改 schema。它啟動時確認自己發行版的 migration 都已套用；缺少時結束並寫出缺少的 migration。
4. Migration 用 expand and contract：一個發行版只新增資料表、欄位與 index；下一個發行版才刪除上一個發行版已不使用的部分。所以上一個發行版的 server 能在新的 schema 上執行。它不認得新發行版才有的 enum 值，例如新的樂譜格式，所以讀取含這種值的資料時回 `500`。[自架指南的「回退」](../self-hosting/README.md#回退)列出受影響的資料。
5. 要改寫大量資料列的修改由背景工作分批執行，不放在 migration 中。刪除舊欄位的 migration 先確認這些背景工作已完成；未完成時 `selah migrate` 結束並寫出原因。

### 升級路徑

| 從 | 到 | 路徑 |
| --- | --- | --- |
| `1.x` | 較新的 `1.y`，中間沒有刪除欄位或資料表的發行版 | 直接升級，migration 依序執行 |
| `1.x` | 較新的 `1.y`，中間有刪除欄位或資料表的發行版 | 先升到那個發行版的前一個發行版，再繼續升級 |
| `1.x` | `2.0` 以上 | 先升到最後一個 `1.y`，再升到 `2.z` |

升級的步驟：驗證 image 簽章、更新設定、備份、改 image tag、啟動。API server 等 migration 成功後才啟動；維運者以 readiness 端點確認。

### 回退

| 情況 | 做法 |
| --- | --- |
| Migration 失敗 | 失敗的 transaction 已 rollback，新的 API server 不啟動。維運者改回上一個 image tag。 |
| 新的發行版有 bug，且 release notes 允許以 image 回退 | 維運者改回上一個 image tag。 |
| Release notes 不允許以 image 回退 | 維運者改回上一個 image tag，再用升級前的備份[還原](#備份與還原)。 |

## 備份與還原

| 資料 | 備份 | 說明 |
| --- | --- | --- |
| PostgreSQL 資料庫 `selah` | 是 | 所有結構化資料 |
| 樂譜檔與資源的檔案 | 是 | 檔案不會改變，每次只複製新檔案 |
| 設定與 secret | 由維運者保管 | 包含 `auth.totp_key`；指南建議存在密碼管理工具 |
| 裝置上的離線儲存 | 否 | 裝置重新下載 |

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

| 欄位 | 內容 |
| --- | --- |
| `timestamp`、`level`、`target`、`message` | 時間（UTC）、層級、模組與事件 |
| `request_id` | 每個請求一個；server 也放在回應標頭與 problem details 中，所以成員回報的錯誤能對到 log |
| `method`、`route`、`status`、`latency_ms` | access log；`route` 是 route 模板，不含 ID |
| `member_id`、`client_type` | 請求有登入工作階段時 |
| `job`、`attempt` | 背景工作事件 |
| `version` | selah 的發行版 |
| `name` | 事件所在 span 的名稱，例如 access log 的 `request` |
| 其他欄位 | 事件自己的內容，例如設定錯誤的 `key` 與 `reason` |

Log 不含的內容見[個人資料](security.md#個人資料)規則 1。

### Metrics

Metrics port 以 Prometheus 的格式提供：

| Metric | 類型 | 用途 |
| --- | --- | --- |
| `http_server_request_duration_seconds` | histogram，依 `method`、`route`、`status_class` | 對照[後端回應時間](README.md#後端回應時間)的目標；bucket 包含每個目標值 |
| `http_server_active_requests` | gauge | 負載 |
| `selah_db_pool_connections` | gauge，依 `state` | 連線池是否用盡 |
| `selah_jobs_pending`、`selah_job_runs_total` | gauge、counter，依 `job` 與 `result` | 背景工作是否堆積或失敗 |
| `selah_sign_in_failures_total` | counter，依 `reason` | 猜密碼的跡象 |
| `selah_score_files_bytes` | gauge | 樂譜檔容量 |
| `selah_build_info` | gauge，依 `version`、`commit` | 目前執行的發行版 |

### Health check

| 端點 | 檢查 | 回應 |
| --- | --- | --- |
| `GET /health/live` | Process 能處理請求 | `200` |
| `GET /health/ready` | PostgreSQL 在 1 秒內回應，且本發行版的 migration 全部套用 | `200`，或 `503` 與失敗的檢查名稱 |

Health 端點不需要登入工作階段，只回傳檢查名稱與結果，不回傳版本號。部署後的檢查見 [`main` 的自動部署](#main-的自動部署)與 [beta 與 stable](#beta-與-stable)。Readiness 不檢查樂譜檔儲存，因為它失敗時只有樂譜檔的上傳與下載受影響（[可靠性](architecture.md#可靠性)）。
