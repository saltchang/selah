# 決定總表

每項技術決定一列。選擇欄寫主要版本，精確版本以 `Cargo.lock` 與 `pnpm-lock.yaml` 為準。理由欄中「需求方：」後面是需求方的理由，「本設計：」後面是本設計的理由；沒有標示的整列都是本設計的決定。改變一項決定時，直接改這一列，並在 PR 說明原因。

Spike 放在各自的 tag，不合併進 `main`；README 寫明執行指令與觀察到的結果：

| Spike | 驗證內容 |
| --- | --- |
| [api-contract](https://github.com/saltchang/selah/tree/spike-api-contract/spikes/api-contract) | Cargo crate 擋住跨層依賴；contract test 依 OpenAPI 檢查 server；sqlx 在編譯時檢查查詢；前端型別由 OpenAPI 產生；Argon2id 的成本 |
| [api-contract-ts7](https://github.com/saltchang/selah/tree/spike-api-contract-ts7/spikes/api-contract) | openapi-typescript 7.13 不能在 TypeScript 7 下產生型別；TypeScript 7 能檢查以 5.9 另外產生的型別 |
| [chinese-search](https://github.com/saltchang/selah/tree/spike-chinese-search/spikes/chinese-search) | PostgreSQL 不裝 extension 做中文歌詞搜尋（在 18.7 與 19.0 執行） |
| [offline-pwa](https://github.com/saltchang/selah/tree/spike-offline-pwa/spikes/offline-pwa) | Chromium 中，service worker 的 app shell 與 IndexedDB 中的樂譜檔離線可用 |
| [offline-pwa-webkit](https://github.com/saltchang/selah/tree/spike-offline-pwa-webkit/spikes/offline-pwa) | 同一個檢查在 WebKit 中通過；WebKit 在 ephemeral context（私密瀏覽）不能把 `Blob` 存入 IndexedDB |
| [pdfjs-csp](https://github.com/saltchang/selah/tree/spike-pdfjs-csp/spikes/offline-pwa) | PDF.js 在 [HTTP 安全標頭](security.md#http-安全標頭)的 CSP 下，以 WebAssembly 解碼自製 PDF 中的 JBIG2 與 JPEG 2000 影像（Chromium 與 WebKit） |
| [pqc-tls](https://github.com/saltchang/selah/tree/spike-pqc-tls/spikes/pqc-tls) | Caddy 與 rustls 以預設設定協商出後量子的 hybrid key exchange `X25519MLKEM768`；不支援的 client 仍能連線 |

## 產品範圍與部署

| 項目 | 選擇 | 考慮過的選項 | 理由 | Spike |
| --- | --- | --- | --- | --- |
| 租戶 | 一個部署服務一間教會 | multi-tenant（每列加 tenant ID）；每間教會一個 PostgreSQL schema | 需求方：各教會自行 host，不需要租戶隔離。 | — |
| 發行與部署 | 本專案發行 container image（`ghcr.io`）與參考部署（Docker Compose 2），不營運任何部署；每間教會的部署就是它的正式環境。其他平台依 [image 的介面](operations.md#image-的介面)部署；第 1 版不提供 Helm chart | 只發行 image，不提供 Compose 檔；同時維護官方的 Helm chart；deb 或 rpm 套件加 systemd | 需求方：repo 將公開，每間教會的環境不同；教會只需要一台能跑 Docker 的主機。本設計：Immich、Paperless-ngx、Plausible 與 Vaultwarden 都以 image 加 Compose 為主要安裝方式；Compose 檔隨每個發行版發布（Immich 的做法），所以檔案與 image 一致；Paperless-ngx、Plausible 與 Vaultwarden 沒有官方的 Helm chart，官方 chart 要多測試與維護一個平台。 | — |
| `main` 的自動部署 | Dev 環境以拉取式部署，確認版本後以 GitHub Deployment status 回報 image digest（[`main` 的自動部署](operations.md#main-的自動部署)） | GitHub Actions 以 SSH 推送到部署環境；self-hosted runner；在公開的 HTTP 端點回傳版本號 | 需求方：GitHub 不連進部署環境，不用 self-hosted runner，dev 環境不在本 repo。本設計：Deployment status 讓 workflow 不需要部署環境的憑證；health 端點不回傳版本號，metrics port 的 `selah_build_info` 已有執行中的 commit，部署端在叢集內讀它，所以 metrics port 不對叢集外開放。 | — |
| Storybook 的發布 | CI 在 `main` 的每個 commit 發布只含 Storybook 靜態檔的 image `selah-storybook`（nginx），dev 環境以拉取的方式提供它（[Storybook 的 image](operations.md#storybook-的-image)）；它不屬於發行版 | GitHub Pages；把 Storybook 放進 selah 的 image；Chromatic | 需求方：Storybook 發布在 dev 環境，不使用 GitHub Pages，本 repo 不做 dev 環境的部署設定。本設計：獨立的 image 讓 selah 的 image 不變大，也讓 dev 環境以與 selah 相同的拉取方式部署它；最後一個 stage 只複製檔案，所以 CI 不以 QEMU 就能建置 `linux/amd64` 與 `linux/arm64`。 | — |
| 內建內容 | image 與 demo 資料不含歌詞與樂譜檔 | 內建公有領域聖詩；向出版社取得授權後內建 | 內建內容等於本專案向每間安裝的教會重製與散布作品，公有領域聖詩的譯本與編曲仍可能受保護。 | — |
| Repo 結構 | 一個 repo（monorepo），頂層依前後端分開：`backend/`、`frontend/`、`openapi/`；根目錄有一個 Cargo workspace 與一個 pnpm 12 workspace；不加 monorepo 建置工具 | 後端、前端、契約分成多個 repo；頂層不分前後端，`apps/`、`crates/`、`packages/` 都在根目錄；加 Nx、Turborepo 或 moon | 需求方：評估前後端是否分資料夾，以及是否導入 monorepo。本設計：一個 repo 讓契約、Rust 與 TypeScript 的修改在同一個 PR 完成（Immich 與 Grafana 的做法）；多個 repo（Lemmy 的做法）要跨 repo 協調契約的版本。selah 的 server 與 client 只透過契約相連，所以頂層依前後端分開（Immich 的 `server/` 與 `web/`），CI 依頂層路徑只跑受影響的一邊；頂層不分的結構用在 Rust 與 TypeScript 互相呼叫的 Tauri 專案（Spacedrive）。約 12 個 crate 與 package 用 Cargo 與 pnpm 原生的 workspace 就夠；CI 超過 10 分鐘時再評估建置工具。 | — |
| 工具版本 | Node.js 26 LTS，版本寫在根目錄的 `.node-version`；pnpm 的版本寫在 `package.json` 的 `packageManager`；Rust 的版本寫在 `rust-toolchain.toml` | 只寫在 `.prototools`；只寫 `engines` 的範圍，不釘選；dev container | 需求方：支援以 proto 管理 Node.js 版本，但 repo 不強制。本設計：proto、fnm、rustup 與 CI 的 `actions/setup-node` 都讀這三個檔，所以每個版本只有一個來源，開發者可用自己的版本管理工具；`.prototools` 只有 proto 會讀。已確認 proto 0.55 在沒有 `.prototools` 時，以 `proto status` 從這三個檔讀出三個版本。 | — |
| 樂譜格式 | 樂譜檔可為 PDF、MusicXML（`.musicxml`、`.mxl`）或 MIDI；第 1 版的樂譜閱讀器只顯示 PDF，其他格式供成員下載 | 只收 PDF；在 client 用 OpenSheetMusicDisplay 或 Verovio 顯示 MusicXML | 需求方：譜可能是電子譜格式。本設計：儲存、權限與下載對所有樂譜格式相同；在 client 顯示 MusicXML 的翻頁時間與版面沒有 spike 驗證，留給產品功能的 issue 決定。 | — |
| 編號 | 每個版本有教會內唯一的正整數編號：server 指定目前最大的編號加 1，2,147,483,647 已被使用時改為指定較小的未使用編號，編輯者可在建立時自訂，之後也可修改；刪除版本後編號可再使用 | 編號建立後不改變，也不重複使用；編號放在作品；caten-music 的語言加集數加首數的 7 碼編號；用 UUID 的前幾碼 | 需求方：教會用編號在紙本譜集找到樂譜。本設計：紙本譜集的一份樂譜對應特定語言與編曲，所以編號屬於版本（caten-music 的編號第一碼也是語言）；可自訂讓教會沿用既有紙本譜集的編號；唯一就保證一個編號只指向一個版本；編號不可改時，打錯的編號只能刪除版本重建，教會也不能重新編排紙本譜集；每次修改都寫入活動紀錄。 | — |

## 後端

| 項目 | 選擇 | 考慮過的選項 | 理由 | Spike |
| --- | --- | --- | --- | --- |
| 架構形式 | Modular monolith：一個 process、一個資料庫，以 bounded context 分模組 | Microservices；每個 bounded context 一個獨立部署的服務 | [規模上限](README.md#規模上限)是一間教會、每秒 50 個請求，一個 process 就夠；自架的教會只要執行一個 selah container；模組邊界由編譯器與 CI 檢查，之後要拆時邊界已經在。 | — |
| 後端語言 | Rust 1（edition 2024，stable） | TypeScript on Node.js；Go | 需求方：後端用 Rust。本設計：一個沒有 garbage collector 的 binary 符合 [API server 記憶體與 image 大小的上限](README.md#資源用量)；Tauri App 的 Rust 程序用同一種語言。 | — |
| Web 框架 | axum 0.8、tower-http、tokio 1 | actix-web；Loco | tower-http 直接提供逾時、body 上限、壓縮、`CatchPanic` 與 request ID；Loco 的 ORM 與目錄結構違反分層規則。 | [api-contract](https://github.com/saltchang/selah/tree/spike-api-contract/spikes/api-contract) |
| 資料存取 | sqlx 0.9，`query!` 系列 macro | Diesel；SeaORM | SQL 保持原生 PostgreSQL（包含搜尋與佇列查詢），編譯器仍會拒絕與 schema 不符的查詢。 | [api-contract](https://github.com/saltchang/selah/tree/spike-api-contract/spikes/api-contract) |
| Migration | sqlx migration，只往前，expand and contract | 每個 migration 附 down script；Atlas 等宣告式工具 | down script 刪欄位會丟掉升級後寫入的資料；expand and contract 讓上一個發行版能在新 schema 上跑，回退只要換 image tag。 | — |
| 錯誤處理 | 每層用 thiserror 2 的型別化錯誤，API 回 RFC 9457 problem details | 全部用 `anyhow`；自訂 JSON 錯誤格式 | 編譯器檢查每個 application 錯誤都對應到一個 HTTP status。 | [api-contract](https://github.com/saltchang/selah/tree/spike-api-contract/spikes/api-contract) |
| 設定 | figment 0.10 與 secrecy | 只用環境變數（`envy`）；`config` crate | figment 依固定順序合併來源，並在值不合法時指出來源；secret 檔讓密碼不出現在環境變數。 | — |
| ID | UUIDv7（`uuid` 1、PostgreSQL 的 `uuidv7()`） | `bigint` sequence；UUIDv4 | 不洩漏筆數也猜不到；insert 前就能產生；依時間排序，B-tree 插入集中在尾端。 | — |
| 背景工作 | PostgreSQL 的 `job` 資料表，API server 內的 worker 用 `FOR UPDATE SKIP LOCKED` 讀 | Redis 佇列加獨立 worker container；`apalis` | 工作與觸發它的修改在同一個 transaction 寫入，自架仍只有一個 selah container 加 PostgreSQL。 | — |
| 寄信 | lettre 0.11（SMTP）、askama 模板、`send_email` 背景工作 | 單一廠商的寄信 HTTP API；在請求中直接寄 | 每家 SMTP 服務都能用，教會可用現有的；寄信工作與修改在同一個 transaction 寫入，寄送失敗時重試。 | — |
| 樂譜檔儲存 | object_store 0.14：本機檔案系統或 S3 相容 bucket，以 SHA-256 為 key，經 API server 下載 | 存在 PostgreSQL（`bytea`）；只用 S3 加 pre-signed URL | 自架不需要物件儲存服務；50 GB 不進資料庫備份；每次下載都經過權限檢查。 | — |
| 登入憑證的保護 | argon2 0.6（Argon2id：19 MiB、2 次、1 lane）；TOTP 用 totp-rs，TOTP secret 以 chacha20poly1305 0.11（XChaCha20-Poly1305）加密 | Argon2id 64 MiB、3 次；bcrypt cost 12；TOTP secret 用 AES-256-GCM 加密 | bcrypt 只用密碼的前 72 bytes；XChaCha20-Poly1305 的 192-bit nonce 可以隨機產生而不怕重複，AES-256-GCM 的 96-bit nonce 不行；spike 量到 OWASP 最低參數的 p95 是 54.7 ms，64 MiB、3 次要 248.5 ms，且每個同時登入多用 64 MiB 記憶體。 | [api-contract](https://github.com/saltchang/selah/tree/spike-api-contract/spikes/api-contract) |
| 登入方法 | email 加密碼、passkey（`webauthn-rs` 0.6）、登入連結、Google、Facebook、Apple、LINE 的第三方登入（`jsonwebtoken` 12 驗證 ID token、`reqwest` 0.13 呼叫 provider，authorization code 加 PKCE） | 只用自有帳號；selah 內建並執行 Keycloak 等獨立的 identity provider；不做 passkey | 需求方：成員能用四種第三方帳號登入與註冊，也能只用 email 加密碼或無密碼登入；加入 passkey。本設計：API server 直接接四家 provider，自架不必多執行一個 identity provider；passkey 能擋釣魚，登入連結不能。 | — |
| 教會自有的登入系統 | 維運者可以設定一個通用的 OpenID Connect provider（教會 provider），並可設為唯一的登入方法；登出用 RP-Initiated Logout 與 Back-Channel Logout | SAML 2.0；LDAP；相信反向 proxy 送來的認證標頭；以 SCIM 同步成員 | 需求方：評估教會能否用自己的 auth 系統登入與登出。本設計：教會 provider 與四家 provider 用同一套流程，只多一組設定；Keycloak、Authentik、Microsoft Entra ID 與 Google Workspace 都提供 OpenID Connect，只有 SAML 或 LDAP 的系統可以經 Keycloak 轉接；Immich 與 Outline 也以通用的 OpenID Connect 支援自有登入系統；認證標頭在反向 proxy 設定錯誤時讓任何人冒充成員。 | — |
| MFA | 管理者與編輯者必須用 MFA（passkey，或其他登入方法加 TOTP）；其他成員可選用。維運者能以 `auth.require_mfa` 關閉這項要求；它預設是 `true`，正式的部署不關閉它 | 所有成員都必須用 MFA（嚴格符合 ASVS 5.0 level 2）；只有管理者必須啟用 TOTP；簡訊或 email 驗證碼 | 需求方：比照 GitHub，依權限要求 MFA。本設計：簡訊需要付費的服務商；email 驗證碼與重設密碼走同一個信箱，信箱被盜時兩個因素一起失守；開發與測試用的部署常以只有密碼的管理者登入，所以要求可以關閉，而 server 無法分辨部署是否正式，所以由維運者設定。偏離的條文見 [ASVS 的偏離](security.md#asvs-的偏離)。 | — |
| 以 App 核准登入 | 第 1 版不做。成員用手機上的 passkey 完成另一台裝置的登入（WebAuthn 的跨裝置驗證：掃 QR code，並以藍牙確認兩台裝置在附近） | 比照 GitHub Mobile，server 以推播請已登入的 Tauri App 核准；web client 顯示 QR code，由已登入的 Tauri App 掃描核准；Tauri App 顯示 TOTP 碼 | 需求方：評估已用 MFA 登入的 App 能否代替 MFA，比照 GitHub Mobile。本設計：推播要經 Apple 與 Google 的服務，憑證屬於 App 的發行者，所以每間教會的 server 都要經本專案營運的轉送服務（Bitwarden 與 Nextcloud 的自架版如此），教會的登入就依賴教會以外的服務；掃 QR code 核准不檢查兩台裝置是否在附近，攻擊者能把自己的 QR code 交給成員掃；passkey 的跨裝置驗證有這項檢查並綁定 origin，也不需要新的 server 功能。本專案開始營運轉送服務時再評估推播。 | — |
| 註冊 | 三種方式：管理者以 email 邀請、管理者產生共用邀請連結、自行註冊後由管理者核准。後兩種是教會設定，預設關閉 | 只用 email 邀請；自行註冊後立即可用；編輯者與 `contributor` 也能產生共用邀請連結 | 需求方：支援第三方登入與註冊；評估以邀請連結註冊。本設計：共用邀請連結讓管理者不必先收集每個人的 email（Slack 與 Discord 的做法）；連結可能被轉寄，所以它只能給 `viewer` 或 `contributor`，有期限與使用次數上限，並可撤銷；只有成員能讀歌詞與樂譜檔（[著作權](security.md#著作權)做法 3），所以只有管理者能讓人成為成員。 | — |
| 復原管理者後的第三方登入 | `selah create-admin` 復原管理者時，server 移除已連結的登入身分（[帳號](security.md#帳號)）。之後的第三方登入與第一次登入相同，依[第三方登入](security.md#第三方登入)規則 3 處理：Google 對這位管理者的 email 有權威時，server 再把 Google 帳號連到這位管理者 | 復原後，第三方登入一律失敗，直到管理者自己重新連結登入身分；復原時不移除登入身分 | 需求方：維持現況，不實作「一律失敗」。本設計：有權威的 email 的擁有者本來就能以這個 email 登入；擋下它會讓管理者在復原後不能用 Google 登入。不移除登入身分時，復原前連結的帳號仍能登入。 | — |
| 後量子密碼 | TLS 1.3 用 hybrid key exchange `X25519MLKEM768`：反向 proxy 預設啟用，API server 的對外連線用 rustls 0.23 加 aws-lc-rs；儲存的資料用 256-bit 對稱金鑰與 hash | 只用 X25519；只用 ML-KEM，不做 hybrid；簽章也改用 ML-DSA | 需求方：用後量子加密對抗量子電腦。本設計：hybrid 在兩種演算法其中一種被破解時仍安全，不支援的 client 仍能連線；憑證與發行簽章還沒有可用的後量子方案；有方案時各自的替換方式見[後量子密碼](security.md#後量子密碼)。 | [pqc-tls](https://github.com/saltchang/selah/tree/spike-pqc-tls/spikes/pqc-tls) |
| 使用分析 | client 把使用事件送到 API，存在 PostgreSQL，保留 25 個月，超過 13 個月的清除成員 ID；資料不離開教會的部署 | 自架 PostHog；Umami 或 Plausible；只分析 access log | 需求方：記錄成員的操作與行為，供最佳化系統與使用體驗。本設計：PostHog 需要 ClickHouse 與 Kafka，超過自架最小主機；Umami 與 Plausible 只統計頁面瀏覽；access log 看不到 client 內的操作與離線時的使用；25 個月能比較連續兩年的同一個月份。 | — |
| 登入工作階段 | 不透明的隨機 token，以 hash 存在 PostgreSQL；web 用 cookie，Tauri App 用 bearer token | 無狀態的簽章 JWT；短效 JWT 加存在資料庫的 refresh token | 登出、改密碼與停權時能立即撤銷，且每個請求只查一次資料庫。 | — |
| Tauri App 的登入 | 所有登入方法都在系統瀏覽器進行，以 PKCE 與 deep link 把結果交回 App（RFC 8252） | 在 webview 中登入；App 自己的登入表單把密碼送到 API | 第三方登入與 passkey 在各平台的 webview 中不可靠；App 不經手密碼；web 與 App 只有一套登入頁。 | — |
| 資料庫權限 | 兩個 role：migration role 擁有 schema，API server 用只能讀寫資料列的 app role | 一個 owner role；PostgreSQL row-level security | SQL injection 或 API server 被入侵時不能改 schema，也不能修改活動紀錄；row-level security 要為每個成員設定資料庫 session，在此規模不值得。 | — |
| 授權 | 4 種權限角色，`application` crate 中的純函式檢查，列表查詢在 SQL 套用同樣規則 | Casbin 或 Cedar 等 policy engine；PostgreSQL row-level security | 規則放得進兩張表，純函式用一個 table-driven test 就能測到每一格。 | — |
| 可觀測性 | tracing 0.1 輸出 JSON log、Prometheus metrics、liveness 與 readiness 端點 | OpenTelemetry 以 OTLP 送 collector；純文字 log | Prometheus 的格式不需要額外元件，維運者既有的監控可以直接抓；OTLP 需要教會沒有的 collector；selah 只有一個 process，distributed tracing 沒有要串起的服務。 | — |

## 資料庫

| 項目 | 選擇 | 考慮過的選項 | 理由 | Spike |
| --- | --- | --- | --- | --- |
| 資料庫 | PostgreSQL 19（參考部署與 CI 使用）；最低支援 18 | 只支援 18；PostgreSQL 17；SQLite | 需求方：教會只需要一台能跑 Docker 的主機；評估能否用 19。本設計：設計不用 extension，也不依賴特定平台的 PostgreSQL，所以能用最新的主要版本；新的部署從 19 開始，少做一次主要版本升級；最低是 18，因為設計用內建的 `uuidv7()`，已有 PostgreSQL 18 的維運者不必先升級。 | [chinese-search](https://github.com/saltchang/selah/tree/spike-chinese-search/spikes/chinese-search) |
| Redis | 不用 | 用 Redis 存登入工作階段、rate limit 與背景工作；只用 Redis 存 rate limit，以支援多個 replica | 需求方：需要時才加 Redis。本設計：在此規模下，登入工作階段與背景工作放 PostgreSQL，rate limit 放記憶體（[發行與部署](operations.md#發行與部署)規則 5），參考部署只需要兩個 container。 | — |
| 中文全文搜尋 | GIN index 建在 `search_tokens(text)`（CJK 單字與雙字、小寫拉丁字），再用 `strpos` 精確複查 | `pg_trgm` 加 `ilike`（`C` 或 `C.UTF-8` locale）；zhparser、pg_jieba、PGroonga；Meilisearch | spike 在 PostgreSQL 18.7 與 19.0 中，只有這個做法讓每個中文查詢都用到 index；最差 p95 是 90.2 ms（18.7）與 136.0 ms（19.0），數值隨機器負載變動，都低於[搜尋目標](README.md#後端回應時間)，且不需要 extension 或額外 server；`pg_trgm` 在 19 的 `C.UTF-8` locale 能索引中文，在 18 不能。 | [chinese-search](https://github.com/saltchang/selah/tree/spike-chinese-search/spikes/chinese-search) |
| 以人物名稱搜尋 | GIN index 建在人物的名稱，搜尋時以署名找到作品與版本 | 每位人物一份搜尋文件；把人物的名稱寫進作品與版本的搜尋文件 | 名稱只存一份，所以修改名稱時不必更新該人物署名的每份搜尋文件。 | — |
| 備份 | 參考部署：每日 `pg_dump` 加樂譜檔增量複製 | 參考部署內建 pgBackRest 的 WAL 封存；volume snapshot | `pg_dump` 與檔案複製不需要額外 server，維運者能在任何受支援的 PostgreSQL 還原；Docker volume 的 snapshot 不保證一致；需要更短 RPO 的維運者在自己的 PostgreSQL 加 WAL 封存。 | — |

## 前端

| 項目 | 選擇 | 考慮過的選項 | 理由 | Spike |
| --- | --- | --- | --- | --- |
| 前端語言 | TypeScript 7（`strict`、`noUncheckedIndexedAccess`）；openapi-typescript 在 `frontend/tools/openapi-gen/` 以 TypeScript 5.9 執行，它支援 TypeScript 7 後移回前端 | TypeScript 5.9；JavaScript 加 JSDoc；ReScript | 需求方：前端用 TypeScript。本設計：由 OpenAPI 產生的型別讓契約的修改在編譯時檢查到每個使用處。openapi-typescript 7.13 用 TypeScript 的 JavaScript API 產生型別，TypeScript 7 沒有這個 API；工具 package 只含 openapi-typescript 與 TypeScript 5.9，TypeScript 7 檢查它產生的型別，欄位改名時一樣編譯失敗。不選 5.9：只有產生型別這一步需要 5.9，其餘的前端程式碼不必為它留在舊版。typescript-eslint 不支援 TypeScript 7，linter 由 #3 選定。 | [api-contract-ts7](https://github.com/saltchang/selah/tree/spike-api-contract-ts7/spikes/api-contract) |
| UI 框架 | React 19 | Svelte；Vue | 需求方：前端用 React。本設計：UI 元件、路由與狀態管理選的 library 都以 React 為對象。 | — |
| 建置與 PWA | Vite 8；service worker 由 web client 的 Vite plugin 在建置時產生 | vite-plugin-pwa 2；Next.js 等 server-rendered 框架 | 需求方：selah-design 的 `INTRO.md` 已選定 Vite 與 PWA。本設計：service worker 只快取 app shell，只需要 precache 清單與 `install`、`activate`、`fetch` 三個事件，自己產生不必多一個依賴；server-rendered 框架需要 Node.js server。 | [offline-pwa](https://github.com/saltchang/selah/tree/spike-offline-pwa/spikes/offline-pwa) |
| 第一頁的渲染 | 訪客的 `/` 是建置時以 React 的 `prerender` 產生的登入頁，client 以 `hydrateRoot` 接手；其他畫面在 client 渲染，見[預先渲染的登入頁](architecture.md#預先渲染的登入頁) | 只在 client 渲染；runtime 的 server rendering（Node.js server 或 TanStack Start）；提高 LCP 的上限；登入頁不用設計系統的元件 | 需求方：LCP 的上限維持 2.5 秒，不採用違反最佳實踐的做法。本設計：只在 client 渲染時，LCP 的元素要等 JavaScript 執行完才出現，#109 在 CI 量到 3.1 秒；原型的登入頁 HTML 包含 LCP 的元素時，本機的 LCP 從 3.8 秒降到 1.2 秒。runtime 的 server rendering 需要 Node.js server，違反只有 API server 與 PostgreSQL 兩個 process 的部署。 | — |
| Tauri App | Tauri 2 | Capacitor；桌面用 Electron 加另一套行動方案 | 需求方：App 用 Tauri 打包，與 web client 共用同一個後端 API。 | — |
| 路由 | TanStack Router 1 | React Router 7（data mode）；wouter | 路徑參數與 search 參數都有型別與 schema 驗證，錯誤的連結在 `tsc` 就失敗。 | — |
| 狀態管理 | TanStack Query 5 管 server 狀態；React state、context 與 URL 管 client 狀態 | Redux Toolkit 加 RTK Query；Zustand 加 SWR | server 狀態需要的快取、重抓與失效由 TanStack Query 提供；剩下的 client 狀態少且是局部的。 | — |
| UI 元件 | React Aria Components 1 | Radix UI Primitives；自己寫 | 涵蓋 selah 需要的 combo box、grid list、日期選擇與鍵盤拖放，並有正體中文的螢幕報讀文字；Radix 沒有日期選擇。 | — |
| 離線儲存 | IndexedDB，不經 library，樂譜檔存為 `ArrayBuffer` | Dexie 4；service worker runtime cache；OPFS 存樂譜檔；樂譜檔存為 `Blob` | client 能列出哪些歌單在裝置上；Tauri App 沒有 service worker 但有 IndexedDB；資料與樂譜檔在同一個 transaction。兩個 object store 與一個 transaction 不需要 Dexie。WebKit 的 ephemeral context（私密瀏覽與 Playwright 的 context）不能把 `Blob` 存入 IndexedDB，`ArrayBuffer` 可以，所以 E2E 能在 WebKit 檢查離線儲存；代價是讀取時整個檔案進入 JavaScript 的記憶體。 | [offline-pwa](https://github.com/saltchang/selah/tree/spike-offline-pwa/spikes/offline-pwa)、[offline-pwa-webkit](https://github.com/saltchang/selah/tree/spike-offline-pwa-webkit/spikes/offline-pwa) |
| PDF 樂譜檔的閱讀 | PDF.js 6（`pdfjs-dist`） | 瀏覽器或作業系統內建的 PDF 檢視器；上傳時在 server 轉成圖片 | client 控制翻頁、鍵盤與深色模式，各平台行為一致；iOS 的 `iframe` PDF 無法翻頁。 | [pdfjs-csp](https://github.com/saltchang/selah/tree/spike-pdfjs-csp/spikes/offline-pwa) |
| i18n | Lingui 6（PO 檔、ICU MessageFormat） | react-i18next；FormatJS | 建置時編譯訊息，runtime 約 3 KB；extractor 讓 CI 能找出缺少的翻譯。 | — |
| 樣式 | 元件的樣式是 `@selah/styles` 的純 CSS，以 class 與 `data-*` 屬性套用，並讀[設計系統](design-system.md#design-token)的 design token 的 CSS 變數。畫面的版面用 Tailwind CSS 4，`@theme` 由 design token 產生 | 元件以 tailwind-variants 組合 Tailwind 的 class；`@selah/styles` 以 Tailwind 的 `@apply` 寫成再編譯；CSS Modules；執行時產生樣式的 CSS-in-JS | 需求方：不使用 React 的專案也能載入元件的樣式。本設計：純 CSS 不經編譯就能載入，也不要求使用它的專案安裝 Tailwind；`@apply` 要先編譯，並讓套件依賴 Tailwind。靜態的 CSS 檔符合 CSP 的 `style-src 'self'`；執行時的 CSS-in-JS 需要 inline style，會被 CSP 擋下。 | — |
| 前端的 schema 驗證 | Valibot 1（route 的 search 參數與表單） | Zod 4；手寫驗證函式 | 只打包用到的驗證函式，有助於[第一頁的 JavaScript 上限](README.md#前端效能)；它實作 Standard Schema，TanStack Router 直接接受。 | — |
| Storybook | Storybook 11（`@storybook/react-vite`），放在 `frontend/apps/storybook`；story 放在元件旁邊，Storybook 收集 `@selah/ui` 與 `@selah/ui-domain` 的 story | Storybook 放在 `frontend/packages/ui`；Ladle；React Cosmos；只寫文件 | 需求方：`@selah/ui` 以 Storybook 管理。本設計：它以 Vite 建置，與 web client 使用同一份 `@selah/tokens` 的 CSS；每個元件的 story 也是視覺比對與 a11y 檢查的對象。Storybook 放在 `frontend/packages/ui` 時要匯入 `@selah/ui-domain`，違反設計系統不匯入 selah 其他套件的規則。 | — |
| 查看所有畫面 | Storybook 的一個 story「Board」在一張畫布以 iframe 嵌入既有的 story，並排出每個頁面的[六種畫面](design-system.md#六種畫面)；PR 的 Storybook 是 CI 的 artifact | Penpot 或 Figma；Storybook manager 的 addon；把 PR 的 Storybook 部署到預覽環境 | 需求方：不用 Penpot 或 Figma，git 不保存截圖，PR 的預覽放在 CI artifact。本設計：iframe 顯示使用中的程式碼，所以沒有另一份設計檔要維護；Board 是 story，所以 dev server、image 與 artifact 都有它，不需要 addon 的 API。 | — |
| 設計系統的套件 | `@selah/tokens`（design token 與字型）、`@selah/styles`（元件的 CSS）、`@selah/ui`（通用的元件）、`@selah/ui-domain`（selah 專用的元件），見[設計系統](design-system.md)的套件表 | 一個 `@selah/ui`，以資料夾分開通用與 selah 專用的元件；token 放在 `@selah/ui` | 需求方：設計系統之後可能抽出成獨立的 library，給其他產品使用。本設計：依賴寫在各自的 `package.json`，dependency-cruiser 檢查匯入，抽出時不必拆檔案；token 獨立成套件，不用 React 的產品也能使用。 | — |
| Design token 的格式 | DTCG JSON（W3C Design Tokens Community Group 的格式，2025.10 版）為唯一來源；Style Dictionary 產生 CSS 變數與 Tailwind 的 `@theme`；對比檢查讀 JSON。深色主題是另一個 JSON 檔，只覆寫 semantic token 中同一路徑的值；產生的 CSS 以 `light-dark()` 寫出兩種主題的顏色，由 `color-scheme` 選擇主題 | Tailwind 的 `@theme` CSS 為來源；TypeScript 物件；自己寫轉換的 script；Terrazzo | 需求方：design token 是核心的設計資產，不依賴特定的 library 或 framework。本設計：DTCG 是 W3C 社群的標準格式，Figma 與其他平台的工具能讀；Style Dictionary 原生支援 DTCG 的 alias，並能另外產生 iOS、Android 等平台的格式。DTCG 2025.10 沒有定義主題，所以深色主題用覆寫檔：每個主題的 token 名稱相同，元件不必知道目前的主題。 | — |
| Design token 的層級 | 兩層：base token 與 semantic token，見[設計系統](design-system.md#design-token) | 一層，只有 semantic token；三層，另加元件專用的 token | 本設計：另一個產品換掉 base token 就有自己的品牌色。元件專用的 token 在 53 個元件的規模下增加的維護大於效益。 | — |
| 設計系統的發布 | 目前是 pnpm workspace 的 private 套件；抽出時才加上 semver 與發布流程 | 現在就發布到 npm registry | 本設計：只有 selah 使用時，發布流程沒有使用者；套件已以 `exports` 與自己的 `package.json` 宣告依賴，抽出時只加發布的步驟。 | — |
| 元件的起點 | React Aria 官方的 Tailwind starter（來源與授權見[元件清單](design-system.md#元件清單)）；starter 沒有的元件以 React Aria Components 手寫；shadcn 的元件在效益大於成本時使用，並在[元件清單](design-system.md#元件清單)標示 | 全部手寫；shadcn/ui（Radix）；React Spectrum | 需求方：以 starter 為主，shadcn 視效益使用。本設計：starter 的元件已用 React Aria Components 與 Tailwind 寫好鍵盤、focus 與 ARIA，selah 只換成自己的 design token；shadcn/ui 以 Radix 為基礎，與 React Aria Components 是兩套互動模型。 | — |
| Variant 的寫法 | 元件輸出 `data-variant`、`data-tone` 與 `data-size` 等屬性，`@selah/styles` 以屬性選擇器設定樣式 | tailwind-variants；class-variance-authority；每個 variant 一個 class | React Aria Components 以 `data-*` 屬性表示狀態，variant 用相同的寫法。HTML 頁面不執行 JavaScript 就能選擇 variant。 | — |
| 字型 | 自架 Inter 與 JetBrains Mono 的 latin 可變字型，以及 Noto Sans TC 的可變字型（依 `unicode-range` 分成約 100 個檔，共約 4.2 MB），全部放在 `@selah/tokens`，並放進 app shell 的 precache | 中文用作業系統的字型，只自架 Inter 與 JetBrains Mono；從 Google Fonts 載入 | 本設計：CSP 的 `font-src 'self'` 不允許 Google Fonts；原型用這三個字型；precache 讓離線時的字型與連線時相同。代價是第一次安裝 service worker 時在背景多下載約 4.2 MB；字型不算進[第一頁的 JavaScript 上限](README.md#前端效能)。需求方在 #100 的 Gate 確認。 | — |
| 圖示 | Lucide（`lucide-react`，ISC），線寬 1.5；selah 的標誌另外手寫 | Phosphor；手寫 SVG；Unicode 符號 | 本設計：starter 的元件已用 Lucide；線條風格接近原型的 inline SVG；只打包用到的圖示。Unicode 符號在各平台的外觀不同，螢幕報讀軟體會唸出符號的名稱。需求方在 #100 的 Gate 確認。 | — |
| 深色主題的範圍 | 整個 client 有淺色與深色主題，依作業系統的 `prefers-color-scheme` 切換；服事模式另有明暗的切換；不做高對比主題，作業系統的高對比模式（`forced-colors`）由 React Aria Components 處理 | 只有服事模式有深色（原型的範圍）；另做高對比主題 | 本設計：[a11y](architecture.md#a11y) 要求兩種主題都通過對比檢查；成員在昏暗的聚會場地使用整個 client，不只服事模式。需求方在 #100 的 Gate 確認。 | — |
| modern-web-guidance 與 React Aria Components 的分工 | React Aria Components 負責互動元件的行為、鍵盤與 ARIA；modern-web-guidance 負責 CSS、版面與平台 API，如 container query、view transition、表單的 autocomplete 與 passkey；兩者衝突時，`@selah/ui` 與 `@selah/ui-domain` 的互動元件依 React Aria Components | 只依 React Aria Components；只依 modern-web-guidance | 需求方：UI 用 modern-web-guidance 與 React Aria Components。本設計：React Aria Components 涵蓋 dialog、menu 等元件的行為，modern-web-guidance 涵蓋元件以外的網頁平台；改 UI 的規則寫在 `AGENTS.md` 的 `s10x: build`。 | — |

## API 契約

| 項目 | 選擇 | 考慮過的選項 | 理由 | Spike |
| --- | --- | --- | --- | --- |
| 契約優先 | 手寫 OpenAPI 3.1，以 Redocly CLI 2 lint 與打包；openapi-typescript 7 與 openapi-fetch 0.17 產生前端型別與 client；Rust route 手寫，以 jsonschema 0.64 的 contract test 檢查 | 由 OpenAPI 產生 Rust server stub；`utoipa` 由程式碼產生 OpenAPI | 需求方：契約優先。本設計：契約在程式碼之前就能 review，前端可以在後端完成前依契約開發；產生的 Rust 程式碼不符合分層規則；code first（`utoipa`）少寫一份 YAML，但契約要等後端程式碼寫完才存在。 | [api-contract](https://github.com/saltchang/selah/tree/spike-api-contract/spikes/api-contract) |
| 傳輸協定 | HTTP 上的 JSON；樂譜檔用 HTTP `Range` 串流；HTTP/2 與 HTTP/3 由反向 proxy 提供 | gRPC-Web 或 Connect；GraphQL | 瀏覽器不能直接用 gRPC，需要轉換層與第二份契約（protobuf）；最大的傳輸是樂譜檔，HTTP 串流加 `Range` 沒有編碼成本；JSON API 在尖峰每秒 50 個請求下的目標（[後端回應時間](README.md#後端回應時間)）不需要二進位協定。 | — |
| 版本策略 | 主版本放路徑（`/api/v1`）、oasdiff 1 找出破壞性修改、`Deprecation` 與 `Sunset` 標頭 | API 主版本放標頭或 media type；依日期的 API 版本 | 每個 URL、log 與契約都看得到版本，瀏覽器與 `curl` 不需要額外標頭。 | — |

## 測試

| 項目 | 選擇 | 考慮過的選項 | 理由 | Spike |
| --- | --- | --- | --- | --- |
| Rust test runner | cargo-nextest 0.9 | `cargo test`；Bazel `rules_rust` | 每個測試在自己的 process 平行執行，並回報慢與不穩定的測試。 | — |
| Rust 資料庫測試 | `#[sqlx::test]`，連真的 PostgreSQL（18 與 19） | 每個測試一個 Testcontainers；只用 mock repository | 每個測試在同一台 server 拿到新的資料庫，SQL 在真的資料庫上執行。 | — |
| 前端單元與元件測試 | Vitest 5、Testing Library 16 | Jest；Node.js 內建的 `node:test` | 與 web client 共用 Vite 設定，不需要另外設定 TypeScript 與 JSX 轉換。 | — |
| E2E 與離線測試 | Playwright 1 | Cypress；WebdriverIO | 能切斷網路（`context.setOffline`），支援 Chromium、WebKit 與 Firefox。 | [offline-pwa](https://github.com/saltchang/selah/tree/spike-offline-pwa/spikes/offline-pwa)、[offline-pwa-webkit](https://github.com/saltchang/selah/tree/spike-offline-pwa-webkit/spikes/offline-pwa) |
| a11y 測試 | `@axe-core/playwright` 4 | Lighthouse CI；Pa11y CI | 在 E2E 測試中檢查每個畫面。 | — |
| 視覺比對 | Playwright 在 CI 的同一個 image 的 container 對 PR head 與 merge-base 的 story 截圖並比對；git 不保存截圖，merge-base 的截圖存在 Actions cache；PR 沒有 label `ui-change` 而外觀改變時失敗 | Chromatic；Percy；Vitest 的 `toMatchScreenshot`；Lost Pixel；把基準圖 commit 進 repo | 需求方：視覺比對自架，git 不保存截圖。本設計：E2E 已用 Playwright；兩邊在同一個 image 的 container 截圖，避免字型的 rendering 因機器不同而產生差異。Commit 基準圖讓每次外觀改變都在 git 歷史留下 PNG。 | — |
| 負載測試 | k6 2，每天排程執行 | Locust；Gatling；每個 PR 執行 | 單一 binary，執行中就檢查 p95 等門檻。GitHub 的 runner 共用硬體，同一個 commit 的回應時間每次不同，所以門檻只在排程執行中檢查，不擋 PR。 | — |
| 第一頁的 JavaScript 大小 | 一個 Node.js script：從 Lighthouse CI 的報告取出首頁載入的每個 JavaScript 檔，以 gzip 壓縮後加總 | size-limit 14；bundlewatch；只算建置出的 `index.html` 列出的檔案 | size-limit 與 bundlewatch 以檔名 pattern 選檔案，分不出哪些 chunk 在首頁載入；`index.html` 不列出首頁 route 用到時才載入的 chunk。Lighthouse 的報告列出瀏覽器開啟首頁時實際載入的檔案，script 不加相依套件。用 gzip 計算，因為每個瀏覽器都接受 gzip；Brotli 的結果較小。 | — |
| 前端效能量測 | Lighthouse CI 0.16，在 PR 的 CI 對 container image 量測 | Playwright 讀 `web-vitals`；WebPageTest | Lighthouse 以模擬的行動裝置與 4G 網路量測 LCP、CLS 與 Total Blocking Time，並有 assertion。它預設模擬的手機比中階平板慢，所以結果比目標的條件嚴。結果寫在 CI 的 job summary，報告存成 CI 的 artifact，不上傳到 Lighthouse CI 的公開暫存服務。 | — |

測試策略見[開發規範](conventions/code.md#測試策略)；每個效能目標的量測見[效能設計](architecture.md#效能設計)。

## 程式碼品質

| 項目 | 選擇 | 考慮過的選項 | 理由 | Spike |
| --- | --- | --- | --- | --- |
| Formatter | Rust：rustfmt（隨 Rust toolchain）；TypeScript、JSON、YAML 與 Markdown：Prettier 3 | Biome 2；oxfmt | Prettier 也排版 `openapi/` 的 YAML、workflow 與文件的 Markdown，一個工具涵蓋前端以外的檔案；Biome 2.6（2026 年 10 月）才開始排版 Markdown 與 YAML，Markdown 的輸出與 Prettier 約 92% 相同，本 repo 的設計文件都是 Markdown；oxfmt 仍是 0.x 的 beta。 | — |
| Linter | Rust：Clippy（隨 Rust toolchain，啟用 `pedantic`）；TypeScript：oxlint 1 加 oxlint-tsgolint 7 的 type-aware 規則 | ESLint 加 typescript-eslint；Biome 2 | typescript-eslint 的 type-aware 規則依賴 TypeScript 的 JS API，TypeScript 7 沒有提供，所以它不支援 TypeScript 7；oxlint-tsgolint 以 TypeScript 7 的編譯器實作 typescript-eslint 的 type-aware 規則，只缺 `naming-convention` 與 `prefer-destructuring`；oxlint 內建 `react`、`jsx-a11y` 與 `typescript` 的規則；Biome 也是 linter，但它的 type-aware 規則用自己的型別推論，不用 TypeScript 編譯器，`noFloatingPromises` 等規則仍在 nursery（不穩定）群組。 | — |
| Coverage | Rust：cargo-llvm-cov 0.9；TypeScript：Vitest 的 `@vitest/coverage-v8` | Tarpaulin；Istanbul | cargo-llvm-cov 用 rustc 內建的 LLVM instrumentation，與 cargo-nextest 整合；v8 coverage 不改寫原始碼，與 Vitest 同一個設定。 | — |
| Mutation testing | Rust：cargo-mutants 27；TypeScript：StrykerJS 10 的 Vitest runner | mutagen；StrykerJS 的 TypeScript checker | cargo-mutants 不需要修改原始碼或加 attribute；mutagen 已不維護；StrykerJS 的 TypeScript checker 依賴 TypeScript 的 JS API，所以不用它，無法編譯的 mutant 由 Vitest 判定。 | — |
| Git hook | lefthook 2 | husky 加 lint-staged；pre-commit（Python） | 一份設定依 glob 只在 commit 含 Rust 或 TypeScript 檔時執行對應的檢查；husky 要另裝 lint-staged 才能只看 staged 的檔；pre-commit 需要 Python。 | — |
| Commit 檢查 | commitlint 21 與 `@commitlint/config-conventional`，檢查 commit message 與 PR title；scope 只允許 `backend`、`web`、`app`、`core`、`ui`、`api-client`、`offline`、`i18n`、`openapi-gen`、`openapi`、`deploy`、`architecture`、`self-hosting`、`deps` | GitHub Action `amannn/action-semantic-pull-request`；只靠 review | 同一份設定檢查 commit message 與 PR title，並限制 type 與 scope；release-please 依 commit 決定版本號，所以格式錯誤要在合併前擋下。 | — |

### 工具檢查的規範

下列規範由工具檢查。表中的 issue 在工具的設定檔設定它們。

| 規範 | 檢查 | 設定的 issue |
| --- | --- | --- |
| 程式碼依 formatter 排版 | `cargo fmt --check`、`prettier --check`，在 pre-commit hook 與 CI 執行 | #4、#5 |
| Lint 的每個警告都是錯誤 | Clippy 啟用 `pedantic`，以 `-D warnings` 執行；oxlint 以 `--type-aware --deny-warnings` 執行，啟用 `react`、`jsx-a11y` 與 `typescript` plugin；在 pre-commit hook 與 CI 執行 | #4、#5 |
| Lint 的例外寫出原因 | Clippy 的 `allow_attributes`、`allow_attributes_without_reason` | #4 |
| 少用巢狀的 `if` 與迴圈 | Clippy 的 `excessive_nesting`、`collapsible_if`、`collapsible_else_if`；oxlint 的 `max-depth`、`max-nested-callbacks`、`no-else-return` | #4 |
| 函式的長度、參數個數與複雜度有上限 | Clippy 的 `too_many_lines`、`too_many_arguments`、`cognitive_complexity`；oxlint 的 `max-lines-per-function`、`max-params`、`complexity` | #4 |
| 非測試的 Rust 程式碼不 panic | Clippy 的 `unwrap_used`、`expect_used`、`panic` | #4 |
| TypeScript 不繞過型別系統 | oxlint 的 `typescript/no-explicit-any`、`typescript/ban-ts-comment`、`typescript/switch-exhaustiveness-check`、`typescript/prefer-readonly-parameter-types` | #4 |
| `domain` 與 `application` 不依賴框架、資料庫、HTTP 或 async runtime | `cargo tree`、架構測試、dependency-cruiser | #5 |
| [各種測試](conventions/code.md#各種測試)的 coverage 門檻 | cargo-llvm-cov、`@vitest/coverage-v8`；產生的程式碼與測試程式碼不計入；`frontend/packages/core` 的 99% 門檻在建立它的 issue 設定 | #5 |
| 測試不自動重試 | cargo-nextest、Vitest 與 Playwright 的重試次數設為 0 | #4 |
| Mutation testing 每週執行，不擋合併 | 排程的 workflow 執行 cargo-mutants；StrykerJS 在建立 `frontend/packages/core` 的 issue 加入 | #5 |
| Commit message 與 PR title 遵守 Conventional Commits | commitlint 的 `type-enum`、`scope-enum` 與 `subject-full-stop` | #4 |
| 變更只經由 PR 的 squash merge 進入 `main`，合併後刪除 branch | `main` 的 ruleset 與 repo 設定（已設定） | — |
| Secret、依賴的授權與 workflow 的釘選 | 見[供應鏈](security.md#供應鏈) | #6 |

## 建置與供應鏈

| 項目 | 選擇 | 考慮過的選項 | 理由 | Spike |
| --- | --- | --- | --- | --- |
| Container image | 一個 image，Rust binary 同時提供 API 與 web client；base 為 `gcr.io/distroless/cc-debian13:nonroot` | API 與 nginx 兩個 image；`scratch` 加 musl 靜態 binary；`debian:13-slim` | 一個 container 一個版本號，web client 與 API 同源；distroless 有 glibc 與 CA 憑證，沒有 shell 與套件管理工具。 | — |
| 分層檢查 | 後端每層一個 Cargo crate 加 `cargo tree`；前端用 dependency-cruiser | 一個 crate 用架構測試檢查 `use`；ESLint `no-restricted-imports` | 違反分層的依賴在編譯時就失敗；dependency-cruiser 用一份設定檢查資料夾與套件規則。dependency-cruiser 以 swc 解析 TypeScript，因為 TypeScript 7.0 沒有它需要的 JS API。 | [api-contract](https://github.com/saltchang/selah/tree/spike-api-contract/spikes/api-contract) |
| 依賴更新 | Renovate | Dependabot；每月手動更新 | Renovate 能延後 3 天才提依賴的新版本，並更新 Actions 的 commit SHA。 | — |
| Rust 依賴政策 | cargo-deny：RustSec 弱點、授權允許清單、wildcard 依賴、只用 crates.io | cargo-audit 加 cargo-license | 一個設定檔檢查四項；任何 RustSec 弱點都讓 CI 失敗，比 critical 或 high 的門檻嚴。 | — |
| 依賴與 image 的弱點掃描 | Grype，只算已有修補的弱點，high 以上讓 CI 失敗；掃描 lockfile 與 container image | Trivy；`pnpm audit`；OSV-Scanner | 同一個工具與門檻掃 lockfile 與 image；`pnpm audit` 與 OSV-Scanner 不能只算已有修補的弱點。 | — |
| npm 套件的授權 | `pnpm licenses list` 對照 `deny.toml` 的授權允許清單 | license-checker | 不加依賴；Rust 與 npm 用同一份允許清單。 | — |
| SAST | Semgrep CE，`p/default` 規則集 | CodeQL | Semgrep 在 CI 的 `security-check` job 中掃 Rust 與 TypeScript，有發現時以結束碼讓 CI 失敗，不依賴 GitHub code scanning 的設定。 | — |
| Secret 掃描 | gitleaks：PR 掃 PR 的 commit，每週掃整個歷史 | TruffleHog；GitHub 的 secret scanning | Repo 公開後另外開啟 GitHub 的 push protection，在 GitHub 拒絕含有 secret 的 push；TruffleHog 把找到的 secret 送到服務驗證。 | — |
| CI 的執行範圍 | 每個 job 以 `if:` 判斷它的輸入與同一個 PR 上一次成功的 commit 是否不同；draft PR 只執行 `quick-check`（[CI 的檢查](conventions/git.md#ci-的檢查)） | workflow 層級的 `paths`；只比對前一次 push；每次 push 執行每個 job | 被 `paths` 跳過的 required check 停在 Pending 並擋住合併；只比對前一次 push 時，失敗的 job 在下一次無關的 push 被跳過並回報成功。以 `if:` 跳過的 job 也回報結果，所以 required check 不變。 | — |
| Workflow 稽核 | zizmor，每個 action 必須以 commit SHA 釘選；`ci.yml` 的 `security-check` job 以 workflow 檔、job 與權限列出允許的寫入權限，其他寫入權限讓 CI 失敗 | actionlint | zizmor 檢查釘選、權限、template injection 與 cache poisoning；actionlint 只檢查語法。 | — |
| Repo 健康度 | OpenSSF Scorecard CLI 的 `--local` 模式，在修改 `.github/` 的 PR 與每週執行 Pinned-Dependencies、Token-Permissions 與 Dangerous-Workflow；不是滿分或有警告時 CI 失敗；只接受 allowlist 列出的 job 與權限的 Token-Permissions 警告，就是 `release-please`、`release` 與 `promote` 三個 job 的 `contents: write`，`promote` 的 `packages: write`，以及 `deploy-beta` 的 `deployments: write` | `scorecard-action` | `scorecard-action` 只在預設 branch 執行；`--local` 在 PR 就擋下。 | — |
| 發版工具 | release-please（`release-please-action` 5）的 release PR，`backend/` 與 `frontend/` 用同一個版本號 | semantic-release；手動打 tag 加 git-cliff | 需求方：提議用 release-please。本設計：commit 已用 Conventional Commits；release PR 讓人在發版前 review 版本號與 CHANGELOG，合併後 CI 才打 tag，並為 `main` 已建置的 image 加上版本 tag；semantic-release 沒有這個 review 步驟。 | — |
| 發版 channel | 每個發行版先在 beta channel（image tag `beta`、GitHub Release 標為 Pre-release）；維護者以 `deploy-beta` workflow 部署到 beta 環境，驗收後以 `promote` workflow 把同一個 digest 改指為 `stable`、`X.Y` 與 `X`，並把發行版設為 Latest（[beta 與 stable](operations.md#beta-與-stable)）；版本號一律是 `X.Y.Z` | 版本號帶 `-beta.N`，stable 另發一版；以 draft 發行版代表 beta；在 promote 前隱藏版本號；加 `latest` tag | 需求方：教會只拿到在 beta 環境驗收過的版本。本設計：promote 不重新建置，所以 stable 的 image 就是 beta 環境驗收的 digest，cosign 簽章與 SBOM 的 attestation 綁在 digest 上而沿用；`-beta.N` 要為同一份程式碼再發一版並重新簽署；n8n 的 `release-push-to-channel.yml` 以 `docker buildx imagetools create` 移動 `stable` tag，做法相同；`X.Y` 與 `X` 只在 promote 時移動，所以固定主要或次要版本的教會也只拿到 stable 版。 | — |
| 發行完整性 | GitHub Actions 的 CI 在建置時 attest SLSA build provenance，發版時以 cosign keyless 簽署 image，並 attest Syft 產生的 CycloneDX SBOM；Tauri App 以各平台的機制簽署 | 只在 release notes 列 image digest；GPG 簽署 checksum 檔 | 教會能用 `cosign verify` 確認 image 來自本 repo 的 CI，不需要管理簽署金鑰；digest 不能證明來源。 | — |
