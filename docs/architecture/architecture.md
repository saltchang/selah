# 架構

各項技術的選擇與理由見[決定總表](decisions.md)。

## C4 圖

### Context

```mermaid
flowchart TB
  member["成員<br/>[Person]<br/>找作品、排歌單、看譜"]
  editor["編輯者或管理者<br/>[Person]<br/>維護曲庫與成員"]
  operator["維運者<br/>[Person]<br/>安裝、升級、備份"]

  selah["selah<br/>[Software system]<br/>一間教會的曲庫、歌單與看譜"]

  smtp["SMTP 服務<br/>[External system]<br/>教會用來寄信的服務"]
  idp["Provider<br/>[External system]<br/>Google、Facebook、Apple、LINE 的第三方登入，或教會 provider"]
  backup["備份儲存<br/>[External system]<br/>磁碟、S3 bucket 或 restic repository"]

  member -- "使用（web 或 Tauri App）" --> selah
  editor -- "使用（web 或 Tauri App）" --> selah
  operator -- "執行與設定" --> selah
  selah -- "寄邀請信、重設密碼信與登入連結（SMTP）" --> smtp
  selah -- "驗證成員的身分（OpenID Connect、OAuth 2.0）" --> idp
  member -- "登入" --> idp
  smtp -- "送達" --> member
  operator -- "複製備份到" --> backup
```

### Container

```mermaid
flowchart TB
  subgraph clients [Client 裝置]
    web["Web client<br/>[Container: React, Vite PWA]<br/>在瀏覽器執行；service worker 快取 app shell"]
    tauri["Tauri App<br/>[Container: Tauri 2，同一份 React 程式碼]<br/>Windows、macOS、Linux、iPadOS、iOS、Android"]
    idb[("離線儲存<br/>[IndexedDB]<br/>已存的歌單、版本與樂譜檔")]
  end

  subgraph server [selah 部署]
    proxy["反向 proxy<br/>[Container: Caddy 或維運者自己的]<br/>終止 TLS、HTTP/2 與 HTTP/3"]
    api["API server<br/>[Container: Rust, axum]<br/>/api/v1 JSON API、web client 靜態檔、<br/>背景工作、metrics 與 health"]
    pg[("PostgreSQL<br/>[Container: database]<br/>所有結構化資料、搜尋文件、背景工作、使用事件")]
    files[("樂譜檔儲存<br/>[檔案系統 volume 或 S3 bucket]<br/>樂譜檔與資源的檔案")]
  end

  smtp["SMTP 服務<br/>[External system]"]
  idp["Provider<br/>[External system]"]

  web -- "HTTPS、JSON、cookie" --> proxy
  tauri -- "HTTPS、JSON、bearer token" --> proxy
  proxy -- "HTTP" --> api
  web --- idb
  tauri --- idb
  api -- "SQL over TLS" --> pg
  api -- "檔案系統或 S3 API" --> files
  api -- "SMTP over TLS" --> smtp
  api -- "HTTPS（OpenID Connect、OAuth 2.0）" --> idp
```

- API server 是一個 container image 中的一個 Rust binary。它同時提供 API 與 web client 的靜態檔，所以兩者同源。
- Web client 與 Tauri App 共用同一份 React 程式碼，只有認證、HTTP 與 app shell 的 adapter 不同。
- selah 是 modular monolith：一個 process、一個資料庫，以 [bounded context](README.md#bounded-context) 分模組。
- Server 不主動推送資料給 client，沒有 WebSocket；client 以 HTTP 請求取得更新。
- 部署方式見[發行與部署](operations.md#發行與部署)。

## 後端分層

每層是一個 Cargo crate，所以違反依賴方向的程式碼無法編譯。箭頭是允許的依賴方向。

```mermaid
flowchart TB
  server["server<br/>（組裝：設定、接線、啟動、CLI 子指令）"]
  api["api<br/>（HTTP route、request 與 response 型別、problem details）"]
  infra["infrastructure<br/>（adapter：PostgreSQL、檔案儲存、SMTP、provider、時鐘、ID）"]
  app["application<br/>（use case、port、授權 policy、transaction 邊界）"]
  domain["domain<br/>（entity、value object、domain 規則、domain event）"]

  server --> api
  server --> infra
  api --> app
  infra --> app
  app --> domain
  api --> domain
  infra --> domain
```

| Crate            | 內容                                                                              | 可依賴的 selah crate    |
| ---------------- | --------------------------------------------------------------------------------- | ----------------------- |
| `domain`         | entity、value object、domain 規則、domain event。不做 I/O，不讀時鐘，不產生亂數。 | 無                      |
| `application`    | use case、port（repository、儲存、寄信、時鐘、ID 產生器的 trait）、授權 policy    | `domain`                |
| `infrastructure` | 實作 port 的 adapter，以及 migration                                              | `domain`、`application` |
| `api`            | HTTP route、request 與 response 型別、錯誤到 problem details 的對應               | `domain`、`application` |
| `server`         | `main`、載入設定、把 adapter 接到 use case、CLI 子指令                            | 全部                    |

規則：

1. `domain` 與 `application` 不依賴任何框架、資料庫、HTTP 或 async runtime 的 crate。#5 的 CI 以 `cargo tree` 檢查兩者的依賴樹。
2. use case 從參數接收 port，不自己建立 adapter。
3. `api` 只呼叫 use case。只有 `infrastructure` 執行 SQL。
4. 一個 use case 是一個 transaction：use case 的資料修改、活動紀錄、搜尋文件與它排入的背景工作一起 commit，或一起 rollback。

### Bounded context 在程式中的位置

每個 crate 為每個 [bounded context](README.md#bounded-context) 建一個模組：`library`、`planning`、`feedback`、`identity`、`search`、`audit`、`analytics`，另有只放 ID 型別的 `shared`。

1. 一個 context 模組只匯入 `shared` 的 ID 型別，以及 `search` 與 `audit` 的 port。
2. use case 需要其他 context 的資料時呼叫自己 context 定義的 port；adapter 以唯讀查詢實作它。例：`planning` 透過一個 port 確認版本存在。
3. #5 的 CI 以架構測試檢查規則 1。

## 前端分層

Web client 與 Tauri App 用同樣的分層。

```mermaid
flowchart TB
  ui["ui<br/>（route、畫面、元件）"]
  infra["infrastructure<br/>（API client adapter、離線儲存、Tauri adapter、service worker）"]
  app["application<br/>（use case、port）"]
  domain["domain<br/>（型別與純函式：排序、分組、權限提示）"]
  client["api-client<br/>（由 OpenAPI 產生的型別與 client）"]

  ui --> app
  ui --> domain
  infra --> app
  infra --> domain
  infra --> client
  app --> domain
```

| 層               | 位置                                                       | 可匯入                                                    |
| ---------------- | ---------------------------------------------------------- | --------------------------------------------------------- |
| `domain`         | `frontend/packages/core`                                   | 只有自己                                                  |
| `application`    | `frontend/packages/core`                                   | `domain`                                                  |
| `infrastructure` | 各 client 的 `infrastructure`、`frontend/packages/offline` | `domain`、`application`、`api-client`、瀏覽器與 Tauri API |
| `ui`             | 各 client 的 `ui`、`frontend/packages/ui`                  | `domain`、`application`、React、UI 元件庫                 |
| `api-client`     | `frontend/packages/api-client`                             | 只有產生的程式碼與它的 runtime                            |

規則：

1. #5 的 CI 以 dependency-cruiser 檢查上表；表中沒列的匯入都不允許。
2. 只有 client 的進入點同時匯入 `infrastructure` 與 `ui`：它建立 adapter，交給 use case。
3. 只有 `infrastructure` 的 adapter 呼叫 API。`ui` 透過 use case 取得資料，以 TanStack Query 快取 server 狀態。
4. 狀態各有一個擁有者：

   | 狀態                                                       | 擁有者                  |
   | ---------------------------------------------------------- | ----------------------- |
   | Server 資料                                                | TanStack Query 的 cache |
   | 連結要保留的狀態（搜尋條件、服事模式的位置）               | URL                     |
   | 整個 client 共用的狀態（主題、語系、網路狀態、登入的成員） | React context           |
   | 離線資料                                                   | 離線儲存                |

5. 畫面只用 `frontend/packages/ui` 的元件；它以 selah-design 的 design token 包裝 React Aria Components。

## 目錄結構

selah 是一個 repo（monorepo）。頂層依前後端分開：`backend/` 放 server 的 crate，`frontend/` 放兩種 client 與它們共用的 package，`openapi/` 是兩者之間的契約。

```text
selah/
├── Cargo.toml                  Cargo workspace：backend/ 的 crate 與 Tauri App 的 Rust crate
├── pnpm-workspace.yaml         pnpm workspace：frontend/ 的 app 與 package
├── package.json                pnpm 的版本（packageManager）
├── .node-version               Node.js 的版本
├── rust-toolchain.toml         Rust 的版本
├── backend/
│   └── crates/
│       ├── domain/
│       ├── application/
│       ├── infrastructure/     含 SQL migration 與信件模板
│       ├── api/
│       └── server/
├── frontend/
│   ├── apps/
│   │   ├── web/                Vite PWA
│   │   └── app/                Tauri App（桌面與行動裝置），含 Tauri 的 Rust crate
│   ├── packages/
│   │   ├── core/               前端 domain 與 application 層
│   │   ├── ui/                 共用元件
│   │   ├── api-client/         由 openapi/ 產生
│   │   ├── offline/            離線儲存 adapter，兩種 client 共用
│   │   └── i18n/               訊息檔
│   └── tools/
│       └── openapi-gen/        openapi-typescript 與 TypeScript 5.9，為 api-client 產生型別
├── openapi/                    API 契約（唯一來源）
├── deploy/                     Dockerfile 與參考部署
├── docs/
│   ├── architecture/
│   └── self-hosting/           給教會的自架指南
└── .github/workflows/
```

規則：

1. Rust 只有根目錄的一個 Cargo workspace 與一份 `Cargo.lock`；TypeScript 只有根目錄的一個 pnpm workspace 與一份 `pnpm-lock.yaml`。
2. `backend/` 與 `frontend/` 互不匯入對方的程式碼；兩者只透過 `openapi/` 相連。
3. 工具的版本各只寫在一個檔：Node.js 在 `.node-version`，pnpm 在 `package.json` 的 `packageManager`，Rust 在 `rust-toolchain.toml`。proto、fnm、rustup 與 CI 都讀這些檔，repo 不要求開發者用哪一種版本管理工具。

## 錯誤處理

| 層               | 錯誤                                                                                                                     | 例子                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| `domain`         | 每個 context 一個型別化的 domain 錯誤                                                                                    | 標題不合法、曲目位置重複、移除最後一位管理者             |
| `application`    | `AppError`：`NotFound`、`Forbidden`、`Conflict`、`Invalid`（包裝 domain 錯誤）、`Unavailable`（port 失敗）、`Unexpected` | —                                                        |
| `infrastructure` | adapter 在 port 把技術錯誤轉成 `AppError`                                                                                | unique violation 轉成 `Conflict`；斷線轉成 `Unavailable` |
| `api`            | 每個 `AppError` 對應到一個 HTTP status 與一個 RFC 9457 problem type                                                      | 下表                                                     |

| 情況                                                              | Status | `type`                            |
| ----------------------------------------------------------------- | ------ | --------------------------------- |
| `Invalid`，或請求不符 request schema                              | 422    | `/problems/validation`            |
| JSON 無法解析、content type 錯誤                                  | 400    | `/problems/bad-request`           |
| 沒有登入工作階段，或登入工作階段已過期                            | 401    | `/problems/unauthenticated`       |
| 登入工作階段已被撤銷，且裝置要刪除離線儲存（[同步](#同步)規則 5） | 401    | `/problems/session-revoked`       |
| `Forbidden`                                                       | 403    | `/problems/forbidden`             |
| `NotFound`                                                        | 404    | `/problems/not-found`             |
| `Conflict`                                                        | 409    | `/problems/conflict`              |
| revision 過期                                                     | 412    | `/problems/precondition-failed`   |
| 修改沒有帶 `If-Match`                                             | 428    | `/problems/precondition-required` |
| Tauri App 的發行版不再受支援（[版本策略](#版本策略)規則 5）       | 426    | `/problems/upgrade-required`      |
| 超過 rate limit                                                   | 429    | `/problems/rate-limited`          |
| `Unavailable`                                                     | 503    | `/problems/unavailable`           |
| `Unexpected`                                                      | 500    | `/problems/internal`              |

規則：

1. 每個錯誤回應的 content type 都是 `application/problem+json`。
2. 驗證錯誤列出每個欄位的 JSON pointer 與訊息代碼。Client 翻譯代碼。
3. 500 與 503 回應只有固定的文字與 `request_id`，不含 SQL、stack trace 或檔案路徑。Server 以同一個 `request_id` 記錄原因。
4. domain 函式回傳 `Result`，不 panic。Server 把請求中的 panic 轉成 500 並記錄。
5. 前端的 API client adapter 把 problem details 轉成型別化的錯誤；use case 回傳成功值或錯誤，不丟例外。

## 設定

`server` 啟動時載入一個型別化的設定。來源由低到高的優先順序：

1. 程式中的預設值。
2. TOML 設定檔（可無）。
3. `SELAH_` 開頭的環境變數。
4. Secret 檔：每個 secret（資料庫密碼、SMTP 密碼、S3 key、provider 的 client secret、加密 TOTP secret 的 `auth.totp_key`）都能用一個環境變數指定存放值的檔案。`auth.totp_key` 是必填的 256-bit 金鑰，維運者以 `selah generate-key` 產生。

規則：

1. Server 啟動時驗證整份設定。值不合法或缺少時，server 結束並寫出是哪個 key。
2. Secret 有自己的型別，log 與 debug 輸出都遮蔽它。
3. 只有 `server` 讀設定，傳一般的值給 adapter。`domain` 與 `application` 沒有設定。
4. Server 只在連線來自設定中列出的反向 proxy 時，才相信 `X-Forwarded-For`。
5. 維運者的設定（本節）與管理者在後台改的[教會設定](README.md#術語表)分開：前者要重新啟動才生效，後者存在資料庫。
6. 前端沒有建置時的 secret。Web client 用自己的 origin 呼叫 API；Tauri App 儲存成員第一次啟動時輸入的 server URL。

## OOP 與 functional programming

| 用途              | 寫法                                                                                                                           | 例子                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| domain 的值與規則 | 不可變的值與純函式。value object 只能由回傳 `Result` 的解析函式建立，所以不合法的值不存在。                                    | `WorkTitle::parse`                                         |
| 狀態改變          | 方法取得 entity 的所有權，回傳新的 entity 與 domain event。use case 儲存 entity，並把 domain event 交給活動紀錄與搜尋的 port。 | `playlist.add_item(...) -> (Playlist, PlaylistItemAdded)`  |
| 對外的邊界        | port 用 trait，每種技術一個 adapter；用組合，不用繼承。                                                                        | `MusicWorkRepository`、`ScoreFileStore`、`Mailer`、`Clock` |
| 集合處理          | iterator 與 `Option`、`Result` 的 combinator                                                                                   | 搜尋結果依語言分組版本                                     |

前端相同：`domain` 是 readonly 型別上的純函式；React 元件是函式；`application` 以函式參數接收 port。

## 資料存取

1. 每個 entity 的 ID 是 UUIDv7。API 以標準 UUID 字串表示 ID。
2. 查詢在編譯時依 schema 檢查，參數一律用 bind，不用字串組 SQL。

資料庫的權限見[資料庫 role](security.md#資料庫-role)，schema 的修改方式見 [migration](operations.md#migration)。

## 樂譜檔儲存

`ScoreFileStore` port 有兩個 adapter：

| Adapter          | 用在                       |
| ---------------- | -------------------------- |
| 本機檔案系統     | 參考部署（預設）           |
| S3 相容的 bucket | 維運者選用 S3 相容的服務時 |

規則：

1. 檔案的 key 是內容的 SHA-256。儲存後的檔案不再改變，所以相同內容只存一次，備份只要複製新檔案。
2. 資料庫存樂譜檔的 metadata（版本、譜種、樂譜格式、hash、大小）。檔案內容不進 PostgreSQL。
3. 上傳與下載都經過 API server。Server 不發 pre-signed URL，bucket 不公開，所以每次下載都經過權限檢查。
4. 上傳時，server 檢查大小不超過[單一樂譜檔上限](README.md#規模上限)，並依檔案內容判斷樂譜格式（PDF、MusicXML、MIDI），不信任副檔名與 `Content-Type`。Server 不解析、不解壓縮樂譜檔。
5. 下載以串流送出，支援 `Range` 請求；server 不把整個檔案讀進記憶體。瀏覽器每次使用快取的樂譜檔前都向 server 重新驗證，所以停權的成員讀不到快取中的檔案。
6. 樂譜閱讀器只顯示 PDF 樂譜檔；其他樂譜格式由成員下載，用其他程式開啟。
7. 沒有任何樂譜檔使用一個 hash 之後，背景工作延後 24 小時才刪除檔案，所以在這之前做的資料庫備份所指的檔案都還在。

## 搜尋

搜尋在 PostgreSQL 中執行，不用 extension，也沒有另一個搜尋服務。

1. 每件作品、每個版本、每張專輯與每位人物各有一份搜尋文件，內容是標題、副標題、名稱、編號、主題、經文出處與歌詞。
2. 修改曲庫的 use case 在同一個 transaction 更新搜尋文件（[bounded context](README.md#bounded-context) 規則 5），所以搜尋結果不落後於資料。
3. Server 把 CJK 文字切成單字與相鄰兩字、把拉丁文字切成小寫單字，建立 GIN index；查詢用同樣的切法，再以原文精確複查每個候選。
4. 排序：標題高於人物，人物高於歌詞。搜尋字串全是數字時，編號完全相同的版本排在最前面。
5. 第 1 版依原字搜尋，不做簡繁轉換。

Spike 在規模上限的資料量下量到的最差 p95 見[決定總表](decisions.md#資料庫)的「中文全文搜尋」列。

## 寄信

1. 信件種類：邀請信、重設密碼信、登入連結與第三方登入的 email 確認信。
2. use case 不直接寄信，而是在自己的 transaction 排入寄信的[背景工作](#背景工作)。寄送失敗時，工作重試約 2 小時；最後仍失敗時，後台顯示這封信沒有寄出。
3. 信中的連結帶單次使用的 token，信中不含密碼。資料庫只存 token 的 hash。
4. 維運者在[設定](#設定)中提供教會的 SMTP 服務（主機、port、帳號、密碼、TLS 模式與寄件者）。
5. 沒有 SMTP 設定時 server 照常啟動，後台顯示尚未設定 email。這時，或寄送失敗時，管理者在後台為邀請與重設密碼產生連結，自己交給成員。

## 背景工作

1. 背景工作存在 PostgreSQL 的 `job` 資料表，由 API server 內的 worker 執行。沒有另一個 worker container，也沒有訊息佇列。
2. 工作種類：寄信、刪除沒有人使用的樂譜檔，以及清理過期的資料（上傳暫存檔、登入工作階段、邀請、使用事件、活動紀錄）。
3. 每個工作都要能重複執行而結果不變。失敗時以 exponential backoff 重試；最後一次失敗後標為 `failed`，並計入 metrics。
4. 多個 API server 同時執行時（如 rolling update），一個工作只由一個 worker 取得，一次定期工作只執行一次。

## 使用分析

使用事件用來分析成員如何使用 selah，供最佳化系統與使用體驗。活動紀錄是稽核用的，兩者分開。

1. Client 記錄使用事件：畫面瀏覽、搜尋（只記搜尋字串的長度與結果數）、開啟版本與樂譜檔、服事模式的開始與結束、建立與修改歌單、存入離線儲存、client 的錯誤，以及[前端效能](README.md#前端效能)的量測值。契約列出事件種類。
2. Client 把使用事件批次送到 API；離線時先存在離線儲存，恢復連線後送出。送出失敗不影響成員的操作。
3. Client 為每筆使用事件記錄發生的時間。Server 加上成員 ID、client 類型、client 的發行版與收到的時間，存入資料庫。保留期限見[個人資料](security.md#個人資料)。
4. 使用事件不含歌詞、筆記與評論的內容、搜尋字串、email 與 IP。
5. 管理者移除成員時的處理見[個人資料](security.md#個人資料)規則 2。
6. 使用分析是教會設定，預設開啟。關閉後 client 不記錄，server 拒收。登入畫面與個人設定說明 selah 記錄哪些使用事件。
7. 使用事件留在教會的資料庫；selah 不把它送到教會以外的服務。只有管理者能在後台讀統計與匯出。

## API

API 是 HTTP 上的 JSON，不用 gRPC（[決定總表](decisions.md#api-契約)的「傳輸協定」列）。

### 契約與產生流程

```mermaid
flowchart LR
  spec["openapi/<br/>（手寫的 OpenAPI 契約）"]
  lint["lint"]
  bundle["打包成一份契約"]
  ts["產生前端型別"]
  client["型別化的 API client"]
  rust["api crate：<br/>手寫 route 與型別"]
  contract["contract test"]
  diff["與上一個發行版比較<br/>找出破壞性修改"]

  spec --> lint --> bundle
  bundle --> ts --> client
  bundle --> contract
  rust --> contract
  bundle --> diff
```

改 API 時：

1. 先改 `openapi/` 中的契約。
2. 重新產生前端型別並提交。改名或刪除的欄位讓 TypeScript 在每個使用處編譯失敗。
3. 改 `api` crate 的 route 與型別。Contract test 對每個 operation 發請求，依契約檢查 status、content type 與 body；契約中有 test 沒呼叫的 operation 時失敗。
4. CI 把契約與上一個發行版的比較；有破壞性修改時失敗，這時依[版本策略](#版本策略)處理。

契約規則：

1. 契約是 OpenAPI 3.1，每個 bounded context 一組檔案。
2. 每個 operation 有 `operationId`、標示 bounded context 的 `tags`，並列出所有可能的 status。
3. 每個錯誤回應用同一個 `Problem` schema（[錯誤處理](#錯誤處理)）。
4. Request schema 拒絕未知欄位，並寫出必填欄位、字串長度與數值範圍。Lint 檢查這些規則。
5. Server 在 `/api/v1/openapi.json` 提供打包後的契約。

### 版本策略

API 的主版本在路徑中：`/api/v1/...`。

相容的修改留在目前的主版本：

- 新增 operation、新增選填的 request 欄位、新增 response 欄位；
- 在 response 的 enum 新增值（client 對每個 enum 都要處理不認得的值）；
- 放寬限制，如加大最大長度。

其他修改都是破壞性的。

破壞性修改的規則：

1. 能用相容修改時就用：在舊欄位旁新增欄位，兩者都保留。
2. 必須破壞時，為受影響的 operation 新增 `/api/v2`，保留 `/api/v1`。
3. 被棄用的 operation 送出 `Deprecation`（RFC 9745）與 `Sunset`（RFC 8594）標頭；移除日期至少在第一個棄用它的發行版之後 6 個月。
4. 只有 selah 的新主版本（如 `2.0`）才移除被棄用的 API 主版本。
5. Tauri App 在每個請求送出自己的版本號。Server 不再支援該發行版時回 `426 Upgrade Required`，App 請成員更新。
6. App store 更新 Tauri App 的時間與教會升級 server 的時間無關，所以 App 會比 server 新。Server 在需要登入工作階段的 API 回應以 `Selah-Version` 標頭送出自己的發行版。一個 Tauri App 發行版支援同一個主版本中、發行未滿 12 個月的每個 server 發行版：App 不對較舊的 server 使用它沒有的 operation。Server 更舊時，App 請成員聯絡維運者升級。CI 以這個範圍中最舊的 server 發行版的 image 執行 client 的 E2E 測試。

### 慣例

| 主題        | 慣例                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 欄位名稱    | JSON 用 `snake_case`                                                                                                                                   |
| 時間        | UTC 的 RFC 3339 字串；服事日期為 `YYYY-MM-DD`                                                                                                          |
| 列表        | Cursor 分頁，`limit` 最多 50；server 不回傳總筆數                                                                                                      |
| 部分更新    | `PATCH` 用 JSON Merge Patch（RFC 7396）                                                                                                                |
| 同時編輯    | Optimistic concurrency：每個曲庫 entity 與每份歌單有 `revision`，修改要帶 `If-Match`。沒帶時回 `428`，revision 過期時回 `412`，client 請成員重新載入。 |
| Idempotency | 建立內容的 `POST` 接受 `Idempotency-Key` 標頭；server 保留 key 24 小時                                                                                 |
| Rate limit  | 超過時回 `429` 與 `Retry-After`                                                                                                                        |

## 離線

離線只能讀；所有修改都要連線。Web client 與 Tauri App 用同一套離線儲存。

### 離線可用的畫面

| 畫面或操作                                       | 離線 | 條件                                            |
| ------------------------------------------------ | ---- | ----------------------------------------------- |
| 開啟 client                                      | 可   | web client 曾在連線時開過一次，或使用 Tauri App |
| 已存的歌單與歌單內容                             | 可   | 歌單已存                                        |
| 歌單的服事模式                                   | 可   | 歌單已存；開始服事模式會自動存                  |
| 樂譜頁、單一版本的服事模式、純歌詞檢視、版本資訊 | 可   | 版本在已存的歌單中                              |
| 搜尋、作品的背景、資源、筆記與評論               | 不可 | —                                               |
| 所有修改、問題回報                               | 不可 | —                                               |
| 登入、登出、邀請                                 | 不可 | —                                               |

離線時 client 顯示狀態列，停用需要連線的操作並標示原因。Client 不排隊等之後再送出修改。

### 儲存的內容

| 資料               | 位置                                                                                                                   |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| App shell          | Web client：service worker 的 precache，下次啟動時更新。Tauri App：打包在 App 中，以 Tauri updater 或 app store 更新。 |
| 歌單、版本、歌詞   | IndexedDB                                                                                                              |
| PDF 樂譜檔         | IndexedDB，以 SHA-256 為 key，所以兩份歌單共用的檔案只存一次                                                           |
| 尚未送出的使用事件 | IndexedDB                                                                                                              |

規則：

1. 成員按「存到裝置」，或開始未存歌單的服事模式時，client 儲存歌單、它的每個版本與每個版本的所有 PDF 樂譜檔。
2. Service worker 只快取 app shell，不快取 API 回應與樂譜檔。離線資料只有離線儲存這一份。
3. Client 在儲存前顯示大小，在個人設定顯示已存資料的總大小；成員可以移除已存的歌單。
4. 服事日期後 30 天（沒有服事日期時為最後使用後 30 天），client 從離線儲存移除該歌單，以釋放裝置的空間。Server 上的歌單不受影響，成員可以再存一次。
5. Client 向瀏覽器要求持久儲存。瀏覽器不同意時，個人設定說明瀏覽器可能刪除離線資料。iPadOS 與 iOS 的 Safari 會刪除 7 天沒有使用的網站的資料，加到主畫面的 web client 不受影響；所以 client 在 Safari 中請成員把 selah 加到主畫面，或使用 Tauri App。
6. 儲存失敗（如空間不足，或 Safari 的私密瀏覽：spike 在 Linux 的 WebKit 中觀察到，私密瀏覽使用的 ephemeral context 不能把 `Blob` 存入 IndexedDB）時，client 仍開啟服事模式，並顯示該歌單離線不可用。

### 同步

資料只從 server 同步到裝置，沒有衝突要合併。

1. 連線時，client 在啟動時與每 15 分鐘更新每份已存歌單。Client 以條件式請求（`ETag`）詢問；沒有變化時 server 回 `304`。
2. 有變化時，client 下載新的歌單、版本與缺少的樂譜檔，在一個 IndexedDB transaction 中換掉舊資料。
3. 成員不再能讀一份歌單（已刪除或不再共享）時，client 移除它並告知成員。
4. 登入工作階段過期，或成員改了密碼、重設了密碼或被重設 MFA 時，client 保留離線儲存，請成員重新登入。
5. 成員被停權或移除、該裝置的登入工作階段被撤銷、成員登出，或另一位成員在同一裝置登入時，client 刪除整個離線儲存。

[offline-pwa](https://github.com/saltchang/selah/tree/spike-offline-pwa/spikes/offline-pwa) 與 [offline-pwa-webkit](https://github.com/saltchang/selah/tree/spike-offline-pwa-webkit/spikes/offline-pwa) 在 Linux 的 headless Chromium 與 WebKit 中確認了 app shell 與已存的樂譜檔離線可用。iPadOS 與 iOS 的離線儲存尚未在實機驗證：Linux 的 WebKit 不是 iPadOS 與 iOS 的 Safari，看不出 Safari 7 天後刪除網站資料的行為與實機的儲存空間上限。#20 在 Android 的 Tauri App 與 Chrome 確認離線儲存。

## 效能設計

[非功能需求](README.md#非功能需求)的每類目標由這些機制達成。Spike 只量過搜尋與 Argon2id 的單一請求；#7 的效能基準在規模上限、尖峰請求量與自架最小主機下量測每個目標。

| 目標                            | 機制                                                                                                                                          |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 第一頁的 JavaScript 大小、LCP   | 依 route 分割程式碼；樂譜閱讀器與後台各自在用到時才載入。檔名帶 hash 的靜態檔永久快取，建置時先壓縮。                                         |
| INP、CLS                        | 列表用虛擬捲動；畫面為晚到的內容預留空間。                                                                                                    |
| 服事模式的翻頁與切換            | 樂譜閱讀器先渲染下一頁；樂譜檔來自離線儲存，不經網路。                                                                                        |
| API 回應時間                    | 每個列表查詢都用 cursor 分頁並有對應的 index；一個請求的查詢次數不隨結果筆數增加；資料庫連線池有上限。                                        |
| 搜尋回應時間                    | GIN index（[搜尋](#搜尋)）。                                                                                                                  |
| 登入回應時間、API server 記憶體 | Argon2id 在 blocking thread 執行，並限制同時計算的數量，所以登入尖峰不佔滿 async runtime，記憶體也不超過上限。                                |
| 樂譜檔的第一個 byte             | 串流與 `Range`（[樂譜檔儲存](#樂譜檔儲存)規則 5）。                                                                                           |
| 資料庫大小                      | 樂譜檔不進資料庫；使用事件與活動紀錄有保留期限。                                                                                              |
| 離線開啟服事模式                | App shell 來自 service worker 的 precache 或 App 本身；歌單與樂譜檔來自離線儲存，不等網路逾時。                                               |
| Image 大小、自架最小主機        | 一個沒有 runtime 的 Rust binary 與 distroless base；部署只有 API server 與 PostgreSQL 兩個 process，沒有 Redis、搜尋服務與 worker container。 |

CI 檢查第一頁的 JavaScript 大小；超過上限時失敗。

## 可靠性

| 失效                      | 行為                                                                                                                                                       |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client 沒有網路           | 見[離線](#離線)。                                                                                                                                          |
| PostgreSQL 無法連線       | API 回 `503`，readiness 失敗。Client 顯示離線狀態，已存的歌單仍可用。                                                                                      |
| 樂譜檔儲存失敗            | 只有樂譜檔的上傳與下載回 `503`；其他功能正常。                                                                                                             |
| SMTP 服務失敗             | 寄信工作重試；管理者可以改用連結（[寄信](#寄信)規則 5）。                                                                                                  |
| 一個 provider 失敗        | 只有該 provider 的登入失敗；其他登入方法正常，已登入的成員不受影響。教會 provider 是唯一的登入方法時，見[教會 provider](security.md#教會-provider)規則 2。 |
| API server 重新啟動或升級 | Server 收到終止訊號後不再接新請求，並完成進行中的請求。執行到一半的背景工作之後重做。                                                                      |

規則：

1. 每個對外呼叫（資料庫、樂譜檔儲存、SMTP、provider）都有逾時。
2. 每個請求有 30 秒的逾時與 body 大小上限。
3. API server 沒有只存在記憶體中的資料，rate limit 的計數除外（[發行與部署](operations.md#發行與部署)規則 5）。

## a11y

目標標準是 WCAG 2.2 AA（[非功能需求](README.md#資安a11y-與語系)）。

機制：

1. 互動元件來自 React Aria Components（經 `frontend/packages/ui`）。
2. Design token 保證淺色與深色主題的對比：文字至少 4.5:1，圖示與邊框至少 3:1。
3. 介面的 `lang` 是介面語系；歌詞的 `lang` 是版本的語言。
4. 樂譜檔是掃描的影像，螢幕報讀讀不到內容；樂譜頁有連到純歌詞檢視的連結。
5. 服事模式的每個操作都能用鍵盤完成，所以藍牙翻頁踏板可用。
6. 裝置要求減少動態效果時，client 停止動畫。

檢查：

| 檢查                                              | 時機                        | 規則                                     |
| ------------------------------------------------- | --------------------------- | ---------------------------------------- |
| 每個畫面的自動掃描（axe）                         | CI 的 E2E 測試              | 有 WCAG 2.2 AA 的違規就失敗              |
| Design token 對比                                 | CI                          | 低於機制 2 的比值就失敗                  |
| 只用鍵盤走一遍、螢幕報讀走一遍（VoiceOver、NVDA） | 每個 minor 發行版之前，人工 | 登入、搜尋、開版本、服事模式看譜、改歌單 |

## i18n

| 項目             | 規則                                                                      |
| ---------------- | ------------------------------------------------------------------------- |
| 訊息的原文       | 英文，寫在程式碼中；以 ICU MessageFormat 處理數字與選擇                   |
| 訊息檔           | 每個語系一份 PO 檔，由工具從程式碼抽出；建置時編譯，client 只載入目前語系 |
| 曲庫內容         | 介面不翻譯；每個版本有自己的語言                                          |
| 信件             | 收件者的介面語系；邀請信用教會的預設語系                                  |
| 錯誤訊息         | API 回傳訊息代碼，client 翻譯                                             |
| 日期、時間與數字 | 瀏覽器的 `Intl`                                                           |

Client 依序選介面語系：成員個人設定、教會設定的預設語系、瀏覽器語言中第一個 selah 支援的語系、`zh-Hant-TW`。切換語系不需重新載入。

CI 抽出訊息；有訊息沒翻譯時失敗。

新增一個介面語系要改四個地方：

1. 前端的語系清單（`frontend/packages/i18n`）。
2. 該語系的訊息檔：抽出訊息後翻譯每一則。
3. 該語系的信件模板（`backend/crates/infrastructure`）。
4. 契約與 `domain` 中的語系 enum。
