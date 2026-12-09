# selah 設計

這些文件定義 selah 的 tech stack、系統架構與開發規範。#4 的專案骨架，以及 #5 到 #8 的 CI 與發版都依照它們進行。

| 文件                               | 內容                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [README.md](README.md)（本文件）   | [非功能需求](#非功能需求)、[domain model](#domain-model)、[術語表](#術語表)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| [decisions.md](decisions.md)       | 決定總表：每項技術決定的選擇、主要版本、考慮過的選項、理由與 spike                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| [architecture.md](architecture.md) | [C4 圖](architecture.md#c4-圖)、[後端分層](architecture.md#後端分層)、[前端分層](architecture.md#前端分層)、[目錄結構](architecture.md#目錄結構)、[錯誤處理](architecture.md#錯誤處理)、[設定](architecture.md#設定)、[OOP 與 FP](architecture.md#oop-與-functional-programming)、[資料存取](architecture.md#資料存取)、[樂譜檔儲存](architecture.md#樂譜檔儲存)、[搜尋](architecture.md#搜尋)、[寄信](architecture.md#寄信)、[背景工作](architecture.md#背景工作)、[使用分析](architecture.md#使用分析)、[API](architecture.md#api)、[離線](architecture.md#離線)、[效能設計](architecture.md#效能設計)、[可靠性](architecture.md#可靠性)、[a11y](architecture.md#a11y)、[i18n](architecture.md#i18n) |
| [security.md](security.md)         | [threat model](security.md#threat-model)、[角色與權限](security.md#角色與權限)、[認證](security.md#認證)、[資料庫 role](security.md#資料庫-role)、[輸入驗證](security.md#輸入驗證)、[HTTP 安全標頭](security.md#http-安全標頭)、[後量子密碼](security.md#後量子密碼)、[個人資料](security.md#個人資料)、[供應鏈](security.md#供應鏈)、[ASVS 的偏離](security.md#asvs-的偏離)、[著作權](security.md#著作權)                                                                                                                                                                                                                                                                                             |
| [operations.md](operations.md)     | 自架營運：[發行與部署](operations.md#發行與部署)、[發版](operations.md#發版)、[升級與回退](operations.md#升級與回退)、[備份與還原](operations.md#備份與還原)、[可觀測性](operations.md#可觀測性)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `conventions/`                     | 開發規範，依任務分成四份：[程式設計與測試](conventions/code.md)、[文件](conventions/docs.md)、[Git 與 PR](conventions/git.md)、[review 檢查清單](conventions/review.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

文件的寫法依[開發規範的文件規則](conventions/docs.md)。

## 非功能需求

測試、#7 的效能基準與監控依這些數字檢查。

### 規模上限

一個部署只服務一間教會。架構不改就能支援以下上限：

| 項目                     | 上限           |
| ------------------------ | -------------- |
| 作品                     | 5,000          |
| 版本                     | 20,000         |
| 成員                     | 500            |
| 同時使用的成員           | 100            |
| 樂譜檔與資源的檔案總容量 | 50 GB          |
| 單一樂譜檔               | 50 MB          |
| 專輯                     | 1,000          |
| 人物                     | 5,000          |
| 歌單                     | 10,000         |
| 歌單項目                 | 100,000        |
| 尖峰請求量               | 每秒 50 個請求 |

### 後端回應時間

API server 從收到請求的第一個 byte 量到送出回應的最後一個 byte，在上述規模與尖峰請求量下：

| 操作                           | p95    | p99      |
| ------------------------------ | ------ | -------- |
| 讀一筆資源（作品、版本、歌單） | 100 ms | 250 ms   |
| 讀一頁列表（最多 50 筆）       | 150 ms | 300 ms   |
| 修改一筆資源                   | 200 ms | 400 ms   |
| 搜尋                           | 300 ms | 600 ms   |
| 登入（含 Argon2id）            | 500 ms | 1,000 ms |
| 樂譜檔的第一個 byte            | 200 ms | 400 ms   |

### 前端效能

Core Web Vitals 用「良好」門檻，以中階平板、4G 網路、第 75 百分位計：

| 指標                                       | 目標        |
| ------------------------------------------ | ----------- |
| LCP                                        | 最多 2.5 秒 |
| INP                                        | 最多 200 ms |
| CLS                                        | 最多 0.1    |
| 第一頁的 JavaScript（壓縮後）              | 最多 200 KB |
| 服事模式翻到樂譜下一頁（已存的樂譜檔）     | 最多 100 ms |
| 服事模式切到下一個歌單項目（已存的樂譜檔） | 最多 300 ms |
| 離線開啟已存歌單的服事模式                 | 最多 2 秒   |

### 可用性與復原

本專案不營運任何部署，所以下表不是對教會的承諾，而是[參考部署](operations.md#發行與部署)的設計目標：

| 項目         | 目標                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------- |
| 每月可用性   | 99.5%。只計 selah 造成的停機：升級、重新啟動與 selah 的故障。主機與網路的故障由維運者負責，不計入 |
| RPO          | 24 小時                                                                                           |
| RTO          | 2 小時                                                                                            |
| 升級停機時間 | 最多 2 分鐘                                                                                       |

### 資源用量

| 項目                               | 目標                                 |
| ---------------------------------- | ------------------------------------ |
| API server 記憶體（尖峰請求量）    | 最多 256 MiB                         |
| API server 記憶體（閒置）          | 最多 64 MiB                          |
| container image（壓縮後）          | 最多 60 MB                           |
| 資料庫大小（規模上限，不含樂譜檔） | 最多 2 GB                            |
| 自架最小主機                       | 1 vCPU、1 GB RAM，加上放樂譜檔的磁碟 |

### 資安、a11y 與語系

| 項目                   | 目標                                 |
| ---------------------- | ------------------------------------ |
| 資安驗證標準           | OWASP ASVS 5.0 level 2               |
| 發行版的已知弱點       | 沒有已有修補的 critical 或 high 弱點 |
| 發布 critical 弱點修補 | 最多 7 天                            |
| a11y                   | WCAG 2.2 AA                          |
| 觸控目標               | 至少 44 × 44 CSS pixel               |
| 第 1 版介面語系        | `zh-Hant-TW`（預設）與 `en`          |

### 支援的 client

| Client                                  | 支援範圍                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| iPadOS 與 iOS 的 Safari                 | 最新 2 個主要版本                                                                                                         |
| 桌面與 Android 的 Chrome、Edge、Firefox | 最新 2 個主要版本                                                                                                         |
| Tauri App                               | Windows 10 以上、macOS 13 以上、Linux（需要 WebKitGTK 4.1，如 Ubuntu 22.04 以上）、iPadOS 與 iOS 17 以上、Android 10 以上 |

版面寬度沿用 selah-design：手機最寬 640 px，平板 768 到 1,199 px（主要裝置），桌面 1,200 px 以上。

## Domain model

來源：selah-design（selah 的介面設計，不在本 repo）的 `INTRO.md` 與原型資料，以及 [caten-music](https://github.com/saltchang/caten-music) 的資料表。

### Bounded context

| Context    | 程式模組    | 概念                                                                                                                 |
| ---------- | ----------- | -------------------------------------------------------------------------------------------------------------------- |
| 曲庫       | `library`   | 作品、版本、編號、歌詞、段落、樂譜檔、資源、專輯、曲目、人物、署名、主題、經文出處                                   |
| 歌單       | `planning`  | 歌單、歌單項目、歌單共享                                                                                             |
| 回饋       | `feedback`  | 問題回報、內部備註、筆記、評論                                                                                       |
| 身分與權限 | `identity`  | 成員、權限角色、服事角色、邀請、共用邀請連結、登入工作階段、登入憑證、登入身分、登入連結、登入嘗試、復原碼、教會設定 |
| 搜尋       | `search`    | 搜尋文件、搜尋結果                                                                                                   |
| 稽核       | `audit`     | 活動紀錄                                                                                                             |
| 使用分析   | `analytics` | 使用事件                                                                                                             |

```mermaid
flowchart LR
  IA[身分與權限]
  LIB[曲庫]
  PLAN[歌單]
  FB[回饋]
  SEARCH[搜尋]
  AUDIT[稽核]
  USAGE[使用分析]

  PLAN -- "版本 ID" --> LIB
  FB -- "作品與版本 ID" --> LIB
  LIB -- "成員 ID" --> IA
  PLAN -- "成員 ID" --> IA
  FB -- "成員 ID" --> IA
  LIB -- "SearchIndex port" --> SEARCH
  LIB -- "AuditLog port" --> AUDIT
  PLAN -- "AuditLog port" --> AUDIT
  FB -- "AuditLog port" --> AUDIT
  IA -- "AuditLog port" --> AUDIT
```

箭頭是依賴方向。Context 之間的規則：

1. 一個 context 只用 ID 指向另一個 context 的概念。
2. 一個 context 只寫入自己的資料表。實作跨 context port 的 adapter 可以讀另一個 context 的資料表，但不寫入。
3. 歌單與回饋依賴曲庫；曲庫不知道歌單與回饋。
4. 所有 context 共用 `shared` 模組中的 ID 型別（shared kernel，見[後端分層](architecture.md#bounded-context-在程式中的位置)）。
5. 搜尋是曲庫的 read model：修改曲庫的 use case 透過 `SearchIndex` port，在同一個 transaction 更新搜尋文件。
6. 每個修改的 use case 與登入透過 `AuditLog` port，在同一個 transaction 寫入活動紀錄。搜尋與稽核不依賴其他 context。
7. 使用分析不依賴其他 context，其他 context 也不依賴它；使用事件只來自 client（[使用分析](architecture.md#使用分析)）。

背景工作不屬於任何 context：每個 context 的 use case 透過 port 排入自己的背景工作（[背景工作](architecture.md#背景工作)）。

[後端分層](architecture.md#後端分層)寫明程式如何檢查這些規則。

### 曲庫

```mermaid
erDiagram
  MUSIC_WORK ||--o{ VERSION : "has"
  MUSIC_WORK }o--o{ THEME : "is about"
  MUSIC_WORK ||--o{ SCRIPTURE_REFERENCE : "cites"
  MUSIC_WORK }o--o{ MUSIC_WORK : "is related to"
  MUSIC_WORK ||--o{ CREDIT : "credits"
  VERSION ||--o{ CREDIT : "credits"
  CREDIT }o--|| PERSON : "names"
  VERSION ||--o| LYRICS : "has"
  LYRICS ||--|{ LYRIC_SECTION : "contains"
  VERSION ||--o{ SCORE_FILE : "has"
  VERSION ||--o{ RESOURCE : "has"
  ALBUM ||--o{ TRACK : "contains"
  TRACK }o--|| VERSION : "plays"
```

- 作品：有標題、副標題（可無）、年份、主題、經文出處、相關的作品、背景說明與詮釋說明。作品可以沒有歌詞，如演奏曲。
- 版本：有編號、版本類型、語言、調、拍號、BPM 與版權聲明。介面依版本類型把版本分成語言組與編曲組。
- 編號：Server 在建立版本時指定目前最大的編號加 1；編輯者可以在建立時自訂，以沿用既有紙本譜集的編號，之後也可以修改。每個顯示版本的畫面都顯示編號。
- 段落：有段落類型（主歌、副歌、橋段等）、標籤（如 `V1`、`C`）與文字。
- 樂譜檔：通常是教會自己上傳的掃描 PDF，也可以是 MusicXML 或 MIDI 檔。
- 資源：投影片、音檔或圖片的檔案，或影片、YouTube、Spotify 等外部連結。可上傳的檔案類型與大小見[輸入驗證](security.md#輸入驗證)規則 5。
- 署名：把一個人物以一種署名角色（如作品的 `lyricist`、版本的 `translator`）連到作品或版本。

曲庫的 invariant：

1. 一件作品至少有一個版本。管理者不能刪除作品的最後一個版本，只能刪除整件作品。
2. 一個版本的每種譜種與樂譜格式最多一個樂譜檔；新上傳的樂譜檔取代舊的。
3. 一張專輯的曲目位置不重複。
4. 一件作品不能與自己相關。
5. 編號在教會內不重複。編輯者修改編號時，server 把舊編號與新編號寫入活動紀錄。

### 歌單

```mermaid
erDiagram
  MEMBER ||--o{ PLAYLIST : "owns"
  PLAYLIST ||--o{ PLAYLIST_ITEM : "contains"
  PLAYLIST_ITEM }o--|| VERSION : "uses"
  PLAYLIST ||--o{ PLAYLIST_SHARE : "is shared by"
  PLAYLIST_SHARE }o--|| MEMBER : "with"
```

- 歌單：有標題、說明（可無）、服事日期（可無）與可見範圍。
- 歌單項目：服事模式先開它的偏好譜種。

歌單的 invariant：

1. 只有擁有者能修改歌單；例外見[可見範圍](security.md#角色與權限)。
2. 一份歌單的項目位置不重複。
3. 管理者刪除版本後，歌單項目保留，並顯示版本已刪除。

### 回饋

- 問題回報：有回報類別、說明、回報者與狀態（`open`、`resolved`、`dismissed`）。

### 身分與權限

- 成員：有顯示名稱、email、一個權限角色、零到多個服事角色，與狀態（`pending`、`active`、`suspended`）。`pending` 是自行註冊後等待管理者核准的成員，不能讀任何資料。
- 服事角色：`pastor`（牧者）、`worship_leader`（主領）、`pianist`（司琴）、`musician`（樂手）、`vocalist`（歌手）、`slide_operator`（PPT 同工）。
- 邀請：狀態為 `pending`、`accepted`、`expired` 或 `revoked`。

身分與權限的 invariant：

1. 教會至少有一位 `active` 的 `administrator`。
2. 一個 email 最多屬於一位成員。
3. `suspended` 的成員沒有有效的登入工作階段。
4. 一個登入身分最多屬於一位成員。

## 術語表

| 名稱          | 程式名稱             | 定義                                                                                                                                                                                             |
| ------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 曲庫          | `library`            | 一間教會的作品、版本、專輯與人物的集合；也是擁有它們的 bounded context。                                                                                                                         |
| 作品          | `MusicWork`          | 一件音樂作品本身，與語言和編曲無關，可以沒有歌詞。名稱沿用 selah-design 的 _Music Work_。                                                                                                        |
| 版本          | `Version`            | 作品的一個具體形式：翻譯、編曲或錄音。selah-design 稱為 _Music Version_。文件中單獨寫「版本」時都指這個概念；selah 的一次發行稱為發行版，其他的版本都帶修飾語，如 API 主版本、主要版本、版本號。 |
| 版本類型      | `VersionKind`        | `translation`（翻譯版本）、`arrangement`（編曲版本）或 `recording`（錄音版本）。                                                                                                                 |
| 歌詞          | `Lyrics`             | 一個版本依序排列的段落。                                                                                                                                                                         |
| 編號          | `CatalogNumber`      | 版本在教會內唯一的正整數，對應紙本譜集中的一份樂譜。                                                                                                                                             |
| 紙本譜集      | （無）               | 教會依編號排列的紙本樂譜。                                                                                                                                                                       |
| 段落          | `LyricSection`       | 歌詞的一部分，如主歌或副歌，有標籤與文字。                                                                                                                                                       |
| 樂譜檔        | `ScoreFile`          | 一個版本的一種譜種、一種樂譜格式的檔案。                                                                                                                                                         |
| 樂譜格式      | `ScoreFormat`        | `pdf`、`musicxml`（未壓縮的 `.musicxml` 或壓縮的 `.mxl`）或 `midi`。                                                                                                                             |
| 譜種          | `ScoreType`          | `staff`（五線譜）、`numbered`（簡譜）、`chord`（和弦譜）或 `lead`（主領譜）。純歌詞不是譜種。                                                                                                    |
| 資源          | `Resource`           | 幫助團隊使用一個版本的連結或檔案。                                                                                                                                                               |
| 專輯          | `Album`              | 一張發行的錄音合輯，有依序排列的曲目。                                                                                                                                                           |
| 曲目          | `Track`              | 專輯中的一個位置，指向一個版本。                                                                                                                                                                 |
| 人物          | `Person`             | 作詞、作曲、翻譯、編曲、出版者或演出者。                                                                                                                                                         |
| 署名          | `Credit`             | 一個人物在作品或版本上的一種署名角色。                                                                                                                                                           |
| 主題          | `Theme`              | 作品的題材，如「恩典」「聖誕」。                                                                                                                                                                 |
| 經文出處      | `ScriptureReference` | 作品引用的聖經段落。                                                                                                                                                                             |
| 歌單          | `Playlist`           | 為一次服事或個人使用而排序的版本清單。                                                                                                                                                           |
| 歌單項目      | `PlaylistItem`       | 歌單中的一個版本，有位置與偏好譜種。                                                                                                                                                             |
| 歌單共享      | `PlaylistShare`      | 讓一位成員能讀一份 `shared` 歌單。                                                                                                                                                               |
| 可見範圍      | `PlaylistVisibility` | `private`（我的）、`shared`（共享給我）或 `church`（教會公開）。                                                                                                                                 |
| 問題回報      | `Report`             | 告訴編輯者一個版本有問題的訊息。                                                                                                                                                                 |
| 回報類別      | `ReportCategory`     | 問題回報的問題種類。                                                                                                                                                                             |
| 內部備註      | `ReportNote`         | 編輯者在問題回報上的內部備註。                                                                                                                                                                   |
| 筆記          | `Note`               | 一位成員在一件作品上只有自己看得到的文字。                                                                                                                                                       |
| 評論          | `Comment`            | 一位成員在一件作品上所有成員都看得到的文字。                                                                                                                                                     |
| 成員          | `Member`             | 在教會的 selah 有帳號的人。                                                                                                                                                                      |
| 權限角色      | `Role`               | 決定成員能做什麼：`administrator`、`editor`、`contributor` 或 `viewer`。                                                                                                                         |
| 服事角色      | `MinistryRole`       | 成員在教會如何服事；不給任何權限。                                                                                                                                                               |
| 邀請          | `Invitation`         | 讓一個 email 以指定的權限角色建立帳號。                                                                                                                                                          |
| 共用邀請連結  | `InvitationLink`     | 不綁定 email、可讓多個人以指定的權限角色註冊的連結，有期限與使用次數上限。                                                                                                                       |
| 登入工作階段  | `Session`            | 證明一個 client 以某位成員登入。                                                                                                                                                                 |
| 登入憑證      | `Credential`         | 成員登入用的密鑰：密碼 hash、passkey 的公鑰或 TOTP secret。                                                                                                                                      |
| Passkey       | `Passkey`            | 成員登入用的 WebAuthn 憑證。                                                                                                                                                                     |
| MFA           | （無）               | 以 passkey 登入，或以其他登入方法加 TOTP 碼登入。                                                                                                                                                |
| 登入身分      | `ExternalIdentity`   | 成員在一個 provider 的帳號，以 provider 與該 provider 給的 subject 識別。                                                                                                                        |
| Provider      | `IdentityProvider`   | 提供第三方登入的服務：`google`、`facebook`、`apple`、`line`，或教會 provider（`church`）。                                                                                                       |
| 教會 provider | （無）               | 教會自己的登入系統，由維運者設定，以 OpenID Connect 連到 selah。                                                                                                                                 |
| 登入連結      | `SignInLink`         | 寄到成員 email、單次使用的連結，成員不用密碼就能登入。                                                                                                                                           |
| 登入方法      | （無）               | 成員登入的一種方式：密碼、passkey、登入連結，或一個登入身分。                                                                                                                                    |
| 登入嘗試      | `SignInAttempt`      | 一次尚未完成的登入連結或第三方登入，綁定開始它的瀏覽器，10 分鐘後過期。                                                                                                                          |
| 設定連結      | （無）               | `selah create-admin` 印出、讓一位管理者設定登入方法的單次使用連結。                                                                                                                              |
| 復原碼        | `RecoveryCode`       | 成員無法取得 TOTP 碼時，代替 TOTP 碼使用一次的碼。                                                                                                                                               |
| 教會設定      | `ChurchSettings`     | 管理者在後台為整間教會設定的值：名稱、預設語系、註冊方式、共用邀請連結的開關與使用分析的開關。維運者的設定檔與環境變數不是教會設定。                                                             |
| 搜尋文件      | `SearchDocument`     | 一件作品、一個版本、一張專輯或一位人物可搜尋的文字。                                                                                                                                             |
| 搜尋結果      | `SearchHit`          | 搜尋的一筆結果：一件作品與其符合的版本、一張專輯或一位人物。                                                                                                                                     |
| 活動紀錄      | `AuditEvent`         | 一次修改或登入的紀錄：執行者、動作、對象、時間，以及動作的細節（如舊編號與新編號）。                                                                                                             |
| 使用事件      | `UsageEvent`         | 成員在 client 的一次操作或一筆效能量測，供分析使用情形。                                                                                                                                         |
| 管理者        | `administrator`      | 權限角色為 `administrator` 的成員。                                                                                                                                                              |
| 編輯者        | `editor`             | 權限角色為 `editor` 的成員。                                                                                                                                                                     |
| 契約          | `openapi/`           | selah API 的 OpenAPI 文件；server 與 client 之間唯一的介面定義。                                                                                                                                 |
| Web client    | `frontend/apps/web`  | 在瀏覽器執行的 Vite PWA。                                                                                                                                                                        |
| Tauri App     | `frontend/apps/app`  | 以 Tauri 2 打包的 App，與 web client 共用同一份 React 程式碼。文件中的「App」都指 Tauri App。                                                                                                    |
| Client        | （無）               | Web client 或 Tauri App。                                                                                                                                                                        |
| Client 類型   | `ClientType`         | 登入工作階段屬於 `web` 或 `app`。                                                                                                                                                                |
| 帳號          | （無）               | 成員登入用的 email、登入憑證與登入身分。                                                                                                                                                         |
| 後台          | （畫面）             | 管理者管理成員、教會設定與活動紀錄的畫面。                                                                                                                                                       |
| 背景工作      | `Job`                | API server 在請求之外執行的工作，存在 `job` 資料表；依種類稱為寄信工作、清理工作等。                                                                                                             |
| 離線儲存      | （無）               | Client 在 IndexedDB 中為離線使用存的歌單、版本與樂譜檔。                                                                                                                                         |
| 純歌詞檢視    | （畫面）             | 只顯示一個版本歌詞的畫面，可在段落之間跳轉。                                                                                                                                                     |
| 樂譜頁        | （畫面）             | 顯示一個版本的樂譜檔、可切換譜種的畫面。                                                                                                                                                         |
| 樂譜閱讀器    | （元件）             | 以 PDF.js 顯示 PDF 樂譜檔的元件。                                                                                                                                                                |
| 個人設定      | （畫面）             | 成員管理自己的帳號、介面語系與離線儲存的畫面。                                                                                                                                                   |
| 服事模式      | （畫面）             | 服事時全螢幕顯示歌單或版本的畫面。                                                                                                                                                               |
| App shell     | （建置產物）         | 不含資料、能啟動 client 的 HTML、JavaScript、CSS、字型與圖示。                                                                                                                                   |
| 維運者        | （無）               | 安裝、升級與備份 selah 部署的人；不是權限角色。                                                                                                                                                  |
| 參考部署      | `deploy/`            | 本專案提供並測試的 Docker Compose 部署。                                                                                                                                                         |
| 發行版        | （無）               | selah 的一次發行，有 Semantic Versioning 的版本號，包含同一個版本號的 image 與 Tauri App。                                                                                                       |
| 反向 proxy    | （無）               | 在 API server 前面終止 TLS 的 server，如 Caddy 或 Traefik。                                                                                                                                      |
| SMTP 服務     | （無）               | 教會用來寄信的外部服務；selah 以 SMTP 連到它。                                                                                                                                                   |
