# 程式設計與測試

## 程式設計

1. 程式結合 OOP 與 functional programming 的優點，寫法依[架構文件的表](../architecture.md#oop-與-functional-programming)。
2. Side effect 只在 `infrastructure` 的 adapter、`server` 與 client 的進入點發生。`domain` 與 `application` 從 port 取得時間、ID 與外部資料。
3. 非必要盡量不寫巢狀的 `if` 與巢狀的迴圈。優先用 early return、guard、`match`，或 iterator 與 combinator。
4. 每個狀態只有一個擁有者，每件事只有一種做法。修改不複製已有的程式碼。
5. 程式中的名稱用[術語表](../README.md#術語表)的程式名稱。新概念先加入術語表。
6. 非必要不寫 comment。需要 comment 時，先改命名或結構，讓程式碼表達同樣的意思。只有三種 comment 可以留下：程式碼無法表達的外部限制（附連結）、`shortcut:` 開頭的已知限制，以及公開 API 的文件。
7. 需要關掉一條 lint 規則時，只關掉一處，並寫出原因。

## 新增讀取功能

讀取功能照「作品列表」切片（operation `listMusicWorks`）新增。依下表的順序寫，每一層先寫測試：

| 層 | 程式碼 | 測試 |
| --- | --- | --- |
| `openapi/` | operation、response schema，以及錯誤用的 `Problem` response。改完重新產生打包後的契約與 `api-client` 的型別並提交。 | Redocly lint |
| 後端 `domain` | 讀出的資料的型別與 value object | Unit |
| 後端 `application` | repository port 與 use case；分頁用 `Page` 與 `PageRequest` | Unit，以記憶體中的假 repository 代替 adapter |
| 後端 `infrastructure` | migration、實作 port 的 adapter；查詢改了就重新產生 sqlx 的離線查詢資料 | Integration，連 PostgreSQL 18 與 19 |
| 後端 `api` | route、response 型別，以及 query 參數的驗證錯誤 | Contract test 對 operation 的每個 status 發請求；契約中有 test 沒呼叫的 operation 時，它失敗 |
| 後端 `server` | 把 adapter 接到 use case | `selah serve` 的 integration 測試 |
| 前端 `domain` 與 `application` | 型別、port 與 use case | Unit，以假 port 代替 adapter |
| 前端 `infrastructure` | 以 `api-client` 實作 port 的 adapter，把 problem 轉成 `AppError` | Integration，以假的 `fetch` 回應 |
| 前端 `ui` | 畫面以 TanStack Query 呼叫 use case；訊息寫成 Lingui 的 message descriptor，抽出後翻譯每個語系 | 元件測試以角色與名稱找元素；E2E 走一遍主要流程並以 axe 掃描畫面 |
| `deploy/` | 效能量測加入新的 operation 與它的回應時間目標 | 排程的 k6 量測 |

## 新增寫入功能

寫入功能照「建立與修改作品」切片（operation `createMusicWork` 與 `updateMusicWork`）新增。寫入功能另外遵守 API 的[慣例](../architecture.md#慣例)與[角色與權限](../security.md#角色與權限)。每一層先做[新增讀取功能](#新增讀取功能)表中的事，再做下表的事。依表的順序寫，每一層先寫測試：

| 層 | 程式碼 | 測試 |
| --- | --- | --- |
| `openapi/` | 建立用 `POST` 與 `Idempotency-Key` 標頭；修改用 `PATCH`、JSON Merge Patch 與必填的 `If-Match` 標頭。Response 帶 `ETag`。列出 `400`、`403`、`412`、`422` 與 `428` 的 `Problem` response。Request schema 設 `additionalProperties: false`。 | Redocly lint |
| 後端 `domain` | 寫入的值的 value object，在建構時驗證；活動紀錄的 `AuditAction` | Unit |
| 後端 `application` | Use case 收下 `Actor`，先檢查權限角色，再產生活動紀錄的 `AuditEvent` 交給 repository。一個 use case 呼叫 repository 一次。修改部分欄位的 use case 例外：它先讀出資源並套用修改，再以 revision 作條件寫入。 | Unit：每個權限角色、`412` 與 idempotency 的情況，以記憶體中的假 repository 代替 adapter |
| 後端 `infrastructure` | Migration 加上 `revision` 欄位；建立功能另外寫入 `idempotency_key` 資料表。Repository 的一個方法是一個 transaction：寫入資料、遞增 `revision`，並寫入活動紀錄。修改以 `revision` 作條件。條件不符時，在同一個 transaction 中查詢失敗的原因，不向連線池要第二條連線。 | Integration：transaction 中途失敗時什麼都沒寫入；同一個 `Idempotency-Key` 只建立一筆 |
| 後端 `api` | Route 要求登入工作階段。Server 對每個修改請求做跨站檢查，route 不必另外處理。Route 從 `If-Match` 讀出 revision，從 `Idempotency-Key` 讀出 key，並回傳 `ETag`。 | Contract test 對 operation 的每個 status 發請求 |
| 後端 `server` | 把 `Clock` 的 adapter 放進 `AppState`，讓 use case 取得活動紀錄的時間 | `selah serve` 的 integration 測試 |
| 前端 `domain` 與 `application` | 寫入用的 port 與 use case，與讀取的 port 分開 | Unit，以假 port 代替 adapter |
| 前端 `infrastructure` | Adapter 送出 `If-Match` 與 `Idempotency-Key`，把 `403` 轉成 `forbidden`、`412` 轉成 `conflict` | Integration，以假的 `fetch` 回應 |
| 前端 `ui` | 表單以 `useActionState` 送出。建立表單在成功之前，對相同的內容重送同一個 `Idempotency-Key`。成員修改內容後，表單使用新的 key。修改失敗於 `conflict` 時，畫面重新載入資料並保留成員輸入的值。成功後讓相關的 query 失效。 | 元件測試；E2E 走一遍建立與修改並以 axe 掃描畫面 |
| `deploy/` | 效能量測加入修改的 operation，目標是「修改一筆資源」的回應時間。每個 VU 只修改自己建立的資料，避免 `412`。 | 排程的 k6 量測 |

## 測試策略

### TDD 流程

每個行為改變都以 red-green-refactor 進行，直到 issue 的每個 completion condition 都有測試。修 bug 時，第一個測試是重現這個 bug 的 regression 測試。只改結構、不改行為時，先補上涵蓋要保持不變的行為的測試。

### 各種測試

| 種類 | 範圍 | 寫法 | 門檻 |
| --- | --- | --- | --- |
| Unit | 後端的 `domain` 與 `application`；前端的 `frontend/packages/core` | 一個測試只檢查一個行為。Use case 的測試以記憶體中的假 port 代替 adapter；時鐘與 ID 也由假 port 提供。 | `domain` 與 `application` 的 line coverage 至少 99% |
| Integration | 後端的 `infrastructure` 與 `api`；前端的 adapter 與 `ui` 元件 | Adapter 的測試連真的 PostgreSQL。`api` 的測試依 `openapi/` 檢查 response。元件的測試以角色與名稱找元素，像使用者一樣操作。 | 全專案的 line coverage 至少 95% |
| E2E | 每個功能的主要流程與離線流程 | 操作 container image、PostgreSQL 與 web client 組成的完整系統，並檢查每個畫面的 a11y。 | 全部通過，沒有 WCAG 2.2 AA 的違規 |
| Regression | 每個修好的 bug | 在能重現 bug 的最低層級寫測試，測試名稱含 issue 編號。Regression 測試是 story 時，issue 編號寫在 story 的註解；story 的名稱描述外觀，不含 issue 編號。Regression 測試不刪除。 | 在修正之前的 commit 上，這個測試失敗 |

規則：

1. 測試不連外部網路服務。第三方 provider 與 SMTP 服務由假 server 代替。
2. 不穩定的測試視為失敗。發現時立即修正它。
3. Rust 的 unit 測試寫在模組旁的 `tests.rs`，例如 `readiness/tests.rs`。Coverage 以檔名排除測試程式碼。
4. 只用來測試行為的 story 加上 tag `!dev`，名稱描述它測試的操作或項目。

### Mutation testing

Mutation testing 的範圍是後端的 `domain` 與 `application`，以及 `frontend/packages/core`。存活的 mutant 代表測試缺少斷言；下一個修改該模組的 PR 補上發現它的測試。
