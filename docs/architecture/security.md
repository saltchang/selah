# 資安與著作權

目標標準是 OWASP ASVS 5.0 level 2（[非功能需求](README.md#資安a11y-與語系)）。設計階段已知不符合的條文與理由列在 [ASVS 的偏離](#asvs-的偏離)。

設計原則：

1. Server 決定每一件事。Client 的檢查只用來改善體驗。
2. 預設拒絕：沒有登入工作階段不能呼叫 API，沒有權限不能讀寫資源，契約沒列的欄位不接受。
3. 每個元件只有它需要的權限：資料庫 role、container、CI job 與 Tauri webview 都是。
4. Secret 與 token 不進 log、不進 repo、不進 JavaScript 讀得到的地方。

## Threat model

用 STRIDE 分析 [container 圖](architecture.md#container)中的每個元件。信任邊界有三條：

- client 裝置與 API server 之間（網際網路）；
- API server 與 PostgreSQL、樂譜檔儲存、SMTP 服務之間（部署內網）；
- 本專案的建置系統與各教會主機之間（供應鏈）。

| #   | 元件        | 威脅                                                              | STRIDE                                    | 對策                                                                                                                                                                                                                                  |
| --- | ----------- | ----------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | API server  | 猜密碼                                                            | Spoofing                                  | Argon2id；每個 email 每 15 分鐘最多 5 次密碼登入失敗；每個 client IP 每分鐘最多 20 次；[密碼規則](#帳號)                                                                                                                              |
| 2   | API server  | 偷登入工作階段 token                                              | Spoofing                                  | 見[登入工作階段](#登入工作階段)、[web client](#web-client) 與 [Tauri App](#tauri-app)                                                                                                                                                 |
| 3   | Web client  | CSRF                                                              | Tampering                                 | Cookie 用 `SameSite=Lax`；server 拒絕跨站的修改請求（檢查 `Sec-Fetch-Site` 與 `Origin`）；request body 只收 JSON                                                                                                                      |
| 4   | Web client  | 經由歌詞、評論或名稱的 XSS                                        | Tampering、Information disclosure         | React 跳脫文字，client 不把內容當成 HTML 插入；[CSP](#http-安全標頭) 不允許 inline script；Trusted Types                                                                                                                              |
| 5   | Web client  | 惡意 PDF 攻擊樂譜閱讀器                                           | Elevation of privilege                    | 樂譜閱讀器關閉 PDF 中的 script 與 `eval`；CSP 限制它能載入的來源                                                                                                                                                                      |
| 6   | API server  | 成員讀到別人的歌單或筆記                                          | Information disclosure                    | 見[角色與權限](#角色與權限)的規則                                                                                                                                                                                                     |
| 7   | API server  | 成員改自己的權限角色（mass assignment）                           | Elevation of privilege                    | Request schema 拒絕未知欄位；改權限角色有管理者專用的 use case                                                                                                                                                                        |
| 8   | API server  | 請求耗盡資源                                                      | Denial of service                         | Body 大小上限、請求逾時、rate limit、同時上傳數量上限、資料庫連線池上限；寄信的端點每個 email 每小時最多 5 封、每個 client IP 每小時最多 20 封                                                                                        |
| 9   | API server  | 列舉成員 email                                                    | Information disclosure                    | 登入、重設密碼與寄登入連結對已知與未知 email 的回應與耗時相同                                                                                                                                                                         |
| 10  | PostgreSQL  | SQL injection                                                     | Tampering                                 | 查詢一律用 bind 參數（[資料存取](architecture.md#資料存取)）；API server 的 role 不能改 schema（[資料庫 role](#資料庫-role)）                                                                                                         |
| 11  | PostgreSQL  | 備份外洩                                                          | Information disclosure                    | 只存密碼與 token 的 hash；TOTP secret 以不在資料庫中的金鑰加密；維運者加密備份（[備份與還原](operations.md#備份與還原)）                                                                                                              |
| 12  | 樂譜檔儲存  | 繞過權限直接取檔                                                  | Information disclosure                    | Bucket 不公開，沒有 pre-signed URL（[樂譜檔儲存](architecture.md#樂譜檔儲存)規則 3）                                                                                                                                                  |
| 13  | 樂譜檔儲存  | 惡意的 MusicXML（XML external entity、ZIP bomb）或 MIDI           | Denial of service、Information disclosure | Server 不解析、不解壓縮樂譜檔；client 只下載這些樂譜格式，不顯示                                                                                                                                                                      |
| 14  | 部署        | Secret 從 log 或 repo 外洩                                        | Information disclosure                    | Secret 只從環境變數或 secret 檔讀取，在 log 中遮蔽；CI 與每次 push 前掃描 secret                                                                                                                                                      |
| 15  | Tauri App   | 裝置上的惡意程式或 webview 中的 script 讀取 token                 | Information disclosure                    | 見 [Tauri App](#tauri-app)                                                                                                                                                                                                            |
| 16  | 供應鏈      | 依賴套件、Action 或建置流程被入侵；被竄改的 image 或 App 到達教會 | Tampering                                 | 見[供應鏈](#供應鏈)                                                                                                                                                                                                                   |
| 17  | 稽核        | 成員否認做過的修改；入侵者刪除紀錄                                | Repudiation                               | 每個修改與登入都寫活動紀錄；API server 的 role 不能修改活動紀錄（[資料庫 role](#資料庫-role)）                                                                                                                                        |
| 18  | API server  | 邀請的連結或共用邀請連結被轉寄                                    | Spoofing                                  | 邀請的 token 單次使用、有期限，並綁定受邀的 email；共用邀請連結的限制見[帳號](#帳號)                                                                                                                                                  |
| 19  | API server  | 用 email 未驗證的登入身分接管成員；攔截或偽造 OAuth callback      | Spoofing                                  | 見[第三方登入](#第三方登入)                                                                                                                                                                                                           |
| 20  | 網路        | 現在錄下 TLS 流量，日後用量子電腦解密                             | Information disclosure                    | 見[後量子密碼](#後量子密碼)                                                                                                                                                                                                           |
| 21  | Client 裝置 | 裝置遺失或被別人使用，讀到離線儲存的歌詞與樂譜檔                  | Information disclosure                    | 瀏覽器的 IndexedDB 不能加密，所以依靠裝置的螢幕鎖定；離線儲存的歌單會到期；成員撤銷該裝置的登入工作階段，或管理者停權該成員後，裝置下次連線時刪除離線儲存。改密碼與重設 MFA 不刪除離線儲存（[同步](architecture.md#同步)規則 4 與 5） |
| 22  | PostgreSQL  | 使用事件洩漏成員的行為                                            | Information disclosure                    | 見[使用分析](architecture.md#使用分析)規則 4 到 7                                                                                                                                                                                     |
| 23  | Web client  | 釣魚網站騙取密碼或 TOTP 碼                                        | Spoofing                                  | Passkey 綁定 server 的 origin，在假網站上不能用；能改曲庫與成員資料的權限角色必須用 MFA（[帳號](#帳號)）                                                                                                                              |
| 24  | API server  | 教會 provider 已停用的人仍有 selah 的登入工作階段                 | Elevation of privilege                    | 見[教會 provider](#教會-provider)規則 5                                                                                                                                                                                               |

每次發行前的資安 review 檢查這張表。

## 角色與權限

每位成員只有一個權限角色。服事角色不給權限。

| 權限角色        | 對象                                               |
| --------------- | -------------------------------------------------- |
| `administrator` | 管理成員與曲庫的成員                               |
| `editor`        | 維護曲庫的成員                                     |
| `contributor`   | 服事的成員：牧者、主領、司琴、樂手、歌手、PPT 同工 |
| `viewer`        | 只看的成員                                         |

「自己的」指該成員建立的。

| 資源                         | 操作                                                                                                   | administrator  | editor | contributor | viewer |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ | -------------- | ------ | ----------- | ------ |
| 作品、版本、專輯、人物、主題 | 讀                                                                                                     | 可             | 可     | 可          | 可     |
|                              | 新增、修改                                                                                             | 可             | 可     | 不可        | 不可   |
|                              | 刪除                                                                                                   | 可             | 不可   | 不可        | 不可   |
| 樂譜檔、資源                 | 讀、下載                                                                                               | 可             | 可     | 可          | 可     |
|                              | 上傳、取代                                                                                             | 可             | 可     | 不可        | 不可   |
|                              | 刪除                                                                                                   | 可             | 不可   | 不可        | 不可   |
| 歌單                         | 讀                                                                                                     | 見可見範圍表   |        |             |        |
|                              | 新增                                                                                                   | 可             | 可     | 可          | 不可   |
|                              | 修改、刪除、共享                                                                                       | 自己的         | 自己的 | 自己的      | 不可   |
|                              | 刪除別人的 `church` 歌單                                                                               | 可             | 不可   | 不可        | 不可   |
| 問題回報                     | 新增                                                                                                   | 可             | 可     | 可          | 不可   |
|                              | 讀                                                                                                     | 全部           | 全部   | 自己的      | 不可   |
|                              | 改狀態、加內部備註                                                                                     | 可             | 可     | 不可        | 不可   |
| 筆記                         | 新增、讀、修改、刪除                                                                                   | 自己的         | 自己的 | 自己的      | 自己的 |
| 評論                         | 讀                                                                                                     | 可             | 可     | 可          | 可     |
|                              | 新增                                                                                                   | 可             | 可     | 可          | 不可   |
|                              | 修改                                                                                                   | 自己的         | 自己的 | 自己的      | 不可   |
|                              | 刪除                                                                                                   | 自己的與別人的 | 自己的 | 自己的      | 不可   |
| 成員                         | 讀名稱與服事角色                                                                                       | 可             | 可     | 可          | 可     |
|                              | 讀 email                                                                                               | 可             | 不可   | 不可        | 不可   |
|                              | 邀請、產生與撤銷共用邀請連結、核准註冊、產生邀請的連結或重設密碼連結、改權限角色、重設 MFA、停權、移除 | 可             | 不可   | 不可        | 不可   |
|                              | 改自己的名稱、email、密碼、passkey、TOTP、登入身分                                                     | 可             | 可     | 可          | 可     |
| 教會設定                     | 讀、修改                                                                                               | 可             | 不可   | 不可        | 不可   |
| 使用事件                     | 讀統計、匯出                                                                                           | 可             | 不可   | 不可        | 不可   |
| 活動紀錄                     | 讀                                                                                                     | 可             | 不可   | 不可        | 不可   |

歌單的可見範圍：

| 可見範圍             | 誰能讀                   | 誰能改               |
| -------------------- | ------------------------ | -------------------- |
| `private`（我的）    | 擁有者                   | 擁有者               |
| `shared`（共享給我） | 擁有者與有歌單共享的成員 | 擁有者               |
| `church`（教會公開） | 所有成員                 | 擁有者；管理者可刪除 |

規則：

1. 權限檢查是 `application` 層的純函式，輸入是執行者與資源。一個測試涵蓋上面兩張表的每一格。
2. 每個 use case 在讀寫前檢查權限。成員不能讀的資源回 `404`，能讀但不能改的回 `403`。
3. 列表查詢在 SQL 中套用同樣的規則；測試比對兩者的結果。
4. 前端只用同樣的規則隱藏操作。

## 認證

除了下列端點，每個 API 都需要登入工作階段：登入、註冊、重設密碼與接受邀請的端點、教會 provider 的 Back-Channel Logout 端點、health 端點、`/api/v1/openapi.json`，以及 web client 靜態檔。

### 帳號

| 項目         | 設計                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 第一位管理者 | 維運者在 server 上執行 `selah create-admin`，取得單次使用、30 分鐘有效的設定連結。已有管理者時，維運者指定一位管理者的 email：server 移除這位管理者的密碼、passkey、TOTP 與復原碼，撤銷其所有登入工作階段，再印出設定連結。每次執行都寫入活動紀錄。                                                                                                                                                                                   |
| 邀請         | 管理者以 email 與權限角色邀請一個人。邀請的連結單次使用，7 天後過期，並綁定受邀的 email。                                                                                                                                                                                                                                                                                                                                             |
| 共用邀請連結 | 教會設定開啟後，管理者產生不綁定 email 的連結，交給多個人註冊。管理者為每個連結指定權限角色（只能是 `viewer` 或 `contributor`）、期限（1 到 30 天，預設 7 天）與使用次數上限（1 到 100，預設 20）。以它註冊的人設定登入方法後直接成為 `active` 的成員。後台列出每個連結的建立者、權限角色、期限、已使用次數與以它註冊的成員；管理者可以隨時撤銷連結。Server 只存 token 的 hash；產生、撤銷與每次使用都寫入活動紀錄。                  |
| 自行註冊     | 教會設定的註冊方式為 `approval` 時，任何人可以註冊成為 `pending` 的成員；管理者核准並指定權限角色後才成為 `active`。預設是 `invitation`，只能用邀請。                                                                                                                                                                                                                                                                                 |
| 登入方法     | 密碼、passkey、登入連結，以及 Google、Facebook、Apple、LINE 與[教會 provider](#教會-provider) 的登入身分。成員可以有多種，每一種都不是必要的。                                                                                                                                                                                                                                                                                        |
| 密碼         | 12 到 128 個字元，沒有組成規則；密碼在 image 內建的外洩密碼清單（外洩資料中最常見的 100,000 筆密碼，ASVS 6.2.4 與 6.2.12）中時拒絕；server 不向外部服務查詢。實作登入的 issue 選定清單，它的授權必須允許隨 image 散布。以 Argon2id 儲存。                                                                                                                                                                                             |
| 登入連結     | Server 把單次使用、10 分鐘有效的連結寄到成員的 email。沒有 SMTP 設定時沒有這種登入方法。                                                                                                                                                                                                                                                                                                                                              |
| Passkey      | WebAuthn 的 passkey，登入時要求裝置驗證成員（生物辨識或裝置密碼），所以 passkey 本身就是 MFA。成員可以登錄多個 passkey。Server 只存公鑰。                                                                                                                                                                                                                                                                                             |
| Email        | 成員改 email 時，server 寄確認連結到新的 email；成員開啟連結後新的 email 才生效，server 並通知舊的 email。                                                                                                                                                                                                                                                                                                                            |
| TOTP         | 啟用後，成員以 passkey 以外的登入方法登入時，都要再輸入 TOTP 碼。成員有單次使用的復原碼。                                                                                                                                                                                                                                                                                                                                             |
| MFA          | 管理者與編輯者必須用 MFA：以 passkey 登入，或以其他登入方法加 TOTP 登入。其他成員可選用。Server 不讓管理者與編輯者只以 passkey 以外的一種登入方法完成登入：這兩種權限角色的成員有 passkey 但沒有啟用 TOTP 時，只能以 passkey 登入。還沒有 passkey 也沒有 TOTP 的管理者或編輯者，登入後只能設定其中一種，設定完成前不能做其他操作；剛被改為這兩種權限角色的成員也一樣。以教會 provider 登入時見[教會 provider](#教會-provider)規則 4。 |
| MFA 的復原   | 成員無法取得 TOTP 碼時用復原碼登入，再重設 TOTP。復原碼也遺失，或 passkey 遺失時，管理者確認該成員的身分後在後台重設 MFA：server 移除該成員的 TOTP、復原碼與 passkey，並撤銷該成員所有登入工作階段。該成員以其他登入方法登入後重新設定；沒有其他登入方法時，管理者產生重設密碼連結。唯一的管理者由維運者執行 `selah create-admin`（見「第一位管理者」列）。                                                                           |
| 重設密碼     | Server 寄出單次使用、30 分鐘有效的連結。重設後撤銷該成員所有登入工作階段。重設密碼不移除 TOTP：成員以新密碼登入時仍要輸入 TOTP 碼。                                                                                                                                                                                                                                                                                                   |

登入連結與第三方登入都只能在開始登入的那個瀏覽器完成：server 把[登入嘗試](README.md#術語表)綁定到該瀏覽器的 cookie，所以別人送來的連結或 callback URL 不能讓成員登入成別人。

### 第三方登入

維運者在[設定](architecture.md#設定)中為每個 provider 提供 client ID 與 client secret；client 只顯示有設定的 provider。Google、Apple 與 LINE 用 OpenID Connect，Facebook 用 OAuth 2.0。

1. Server 用 authorization code flow，加 PKCE、`state` 與 `nonce`，並驗證 ID token。Server 只取得 subject、email 與名稱，不儲存 provider 的 token。
2. Server 以 provider 與 subject 找登入身分。
3. 找不到時，只有在 email 已驗證後，server 才把登入身分連到同一個 email 的成員、接受該 email 的邀請，或開始註冊。Google 與 Apple 保證 email 已驗證；Facebook 與 LINE 不保證，所以 server 先寄確認信。
4. 沒有 SMTP 設定，或 provider 沒有回傳 email 時，server 只接受已連結的登入身分。
5. 成員在個人設定連結或移除登入身分。

### 教會 provider

教會已有自己的登入系統時，維運者在[設定](architecture.md#設定)中提供一個 OpenID Connect provider 的 issuer、client ID、client secret 與顯示名稱。selah 不支援 SAML 與 LDAP；只有這兩種協定的登入系統經 Keycloak 等 identity provider 轉成 OpenID Connect。

1. 教會 provider 的登入流程與[第三方登入](#第三方登入)規則 1 到 3 相同。Server 相信教會 provider 回傳的 email 已驗證。
2. 維運者可以把教會 provider 設為唯一的登入方法。這時 client 只顯示它，server 拒絕其他登入方法。教會 provider 故障時，維運者關閉這項設定並重新啟動 server，再以 `selah create-admin` 讓一位管理者設定登入方法。
3. 維運者可以設定：第一次以教會 provider 登入的人直接成為 `viewer`。沒有這項設定時，這個人依教會設定的註冊方式處理。selah 不從教會 provider 取得權限角色；管理者在後台指定。
4. 維運者可以設定代表 MFA 的 `acr` 或 `amr` 值。Server 在登入請求中要求這個值；ID token 帶有它時，這次登入就符合 [MFA](#帳號) 的要求。沒有這項設定，或 ID token 沒有這個值時，管理者與編輯者以教會 provider 登入後還要輸入 TOTP 碼（ASVS 6.8.4）。教會 provider 是唯一的登入方法時 passkey 不能用，所以還沒有啟用 TOTP 的管理者與編輯者在登入後只能設定 TOTP。
5. 登出：成員在 selah 登出時，server 撤銷登入工作階段，並把瀏覽器導向教會 provider 的登出端點（RP-Initiated Logout）。教會 provider 登出或停用一個人時，以 Back-Channel Logout 通知 server，server 撤銷該成員以教會 provider 建立的登入工作階段。教會 provider 不支援 Back-Channel Logout 時，管理者在 selah 停權該成員。

### 登入工作階段

登入工作階段的 token 是不透明的 256-bit 亂數；資料庫只存它的 hash。Server 在每個請求查一次資料庫，所以撤銷立即生效。

| 規則               | 值                                                                                                                                                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 閒置逾時           | 30 天                                                                                                                                                                                                                                         |
| 絕對逾時           | 90 天                                                                                                                                                                                                                                         |
| 敏感操作的重新驗證 | 成員驗證後 15 分鐘內不用再驗證。敏感操作是改 email、改密碼、新增或移除 passkey、改 TOTP、連結或移除登入身分、改權限角色、核准註冊、產生共用邀請連結、產生邀請的連結或重設密碼連結、重設成員的 MFA、停權、移除成員、改教會設定、匯出使用事件。 |
| 同時的登入工作階段 | 每位成員的數量不限：成員在多台裝置使用 selah。                                                                                                                                                                                                |
| 撤銷               | 登出撤銷一個；改密碼、重設密碼、重設 MFA、停權與移除成員撤銷該成員全部；成員能查看並撤銷自己的登入工作階段。                                                                                                                                  |
| 撤銷後的離線儲存   | 見[同步](architecture.md#同步)規則 4 與 5。                                                                                                                                                                                                   |

逾時的理由：成員通常每週服事一次，並在沒有網路的場地使用已存的歌單。短於一週的閒置逾時會讓成員在服事現場被登出。這兩個值比 NIST SP 800-63B 對 AAL2 的重新驗證要求長；補償措施是敏感操作的重新驗證、可立即撤銷的登入工作階段與活動紀錄。ASVS 5.0 的 7.1.1 要求文件寫明這項理由，所以這不是 ASVS 的偏離。

### Web client

Server 把 token 放在 cookie：`__Host-` 前綴、`Secure`、`HttpOnly`、`SameSite=Lax`。

### Tauri App

Tauri App 的 webview 與 server 不同站，所以不能用 cookie；App 用 bearer token。

1. 所有登入方法都在系統瀏覽器進行（RFC 8252），不在 webview 中，所以 passkey 與第三方登入在每個平台都能用：App 以 PKCE challenge 開啟 server 的登入頁；成員登入後，server 以 deep link 交給 App 單次使用的 code；App 以 code 與 PKCE verifier 換取 token。App 不經手密碼。
2. Token 存在作業系統的安全儲存（Keychain、Credential Manager、Secret Service、Android Keystore），不進 webview 的 JavaScript。
3. Webview 透過 App 的 Rust 程序呼叫 API，由 Rust 程序加上 token。
4. Webview 只能使用 App 明確允許的指令，並且不能載入遠端的 script。
5. Server 只對 client 類型 `app` 的登入工作階段接受 bearer token，只對 `web` 的接受 cookie。

這個登入流程沒有 spike；#18 在 Linux 桌面與 Android 確認系統瀏覽器登入與 deep link。

## 資料庫 role

| Role           | 用在            | 權限                                                    |
| -------------- | --------------- | ------------------------------------------------------- |
| Migration role | `selah migrate` | 擁有 `selah` 資料庫的 schema，能建立與修改資料表        |
| App role       | `selah serve`   | 只能讀寫資料列，不能改 schema；對活動紀錄只能新增與讀取 |

兩個 role 都不是 superuser，也不能存取其他資料庫。過期的活動紀錄由 migration role 擁有的資料庫函式刪除，它只刪除超過[保留期限](#個人資料)的列。

## 輸入驗證

1. 契約：`api` 拒絕不符 request schema 的請求（未知欄位、型別錯誤、字串超長），回應見[錯誤處理](architecture.md#錯誤處理)。
2. Domain：value object 解析輸入，所以不合法的值進不了 use case。
3. 資料庫：constraint 重複最重要的規則（必填、唯一、foreign key、範圍）。
4. 文字：server 轉成 Unicode NFC、去掉頭尾空白，拒絕控制字元。
5. 檔案：server 依內容判斷類型，不信任 client 的 `Content-Type`（[樂譜檔儲存](architecture.md#樂譜檔儲存)規則 4）。資源的檔案只收圖片（PNG、JPEG、WebP，最多 10 MB）、音檔（MP3、M4A，最多 50 MB）與投影片（PDF、PPTX，最多 50 MB）；影片只收外部連結。
6. 資源的外部連結只收 `https`。

## HTTP 安全標頭

API server 在每個回應送出這些標頭，所以自架的教會不必在反向 proxy 設定它們：

| 標頭                                  | 值                                                                                                                                                                                                                                                                    |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy`             | `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'` |
| `Content-Security-Policy-Report-Only` | `require-trusted-types-for 'script'`；樂譜閱讀器與 web client 都通過後改為強制                                                                                                                                                                                        |
| `Strict-Transport-Security`           | `max-age=63072000`；`includeSubDomains` 由維運者以設定開啟                                                                                                                                                                                                            |
| `X-Content-Type-Options`              | `nosniff`                                                                                                                                                                                                                                                             |
| `Referrer-Policy`                     | `same-origin`                                                                                                                                                                                                                                                         |
| `Permissions-Policy`                  | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), fullscreen=(self)`                                                                                                                                                                                     |
| `Cross-Origin-Opener-Policy`          | `same-origin`                                                                                                                                                                                                                                                         |
| `Cross-Origin-Resource-Policy`        | `same-origin`                                                                                                                                                                                                                                                         |
| `X-Frame-Options`                     | `DENY`                                                                                                                                                                                                                                                                |
| `Cache-Control`                       | API 回應 `no-store`；樂譜檔 `private, no-cache`；檔名帶 hash 的 web client 檔案 `public, max-age=31536000, immutable`；`index.html` 與 service worker `no-cache`                                                                                                      |

Web client 不從其他 origin 載入任何資源：字型、script 與樣式都由 API server 提供。PDF.js 以 WebAssembly 解碼掃描樂譜常用的 JBIG2 與 JPEG 2000 影像（`pdfjs-dist` 6 附 `jbig2.wasm` 與 `openjpeg.wasm`）。[pdfjs-csp](https://github.com/saltchang/selah/tree/spike-pdfjs-csp/spikes/offline-pwa) 確認 PDF.js 在這份 CSP 下以 WebAssembly 解碼這兩種影像；沒有 `'wasm-unsafe-eval'` 時，PDF.js 改用 JavaScript 版的解碼器，畫面相同，但 Chromium 中一頁的顯示時間較長。#19 確認樂譜閱讀器在這份 CSP 下能顯示樂譜檔。

CSP 不含 `upgrade-insecure-requests`：WebKit 對 `http://127.0.0.1` 也把每個請求改成 https，所以以 http 執行的開發環境與 E2E 測試在 WebKit 中無法載入 script。在 https 的部署中這個指令沒有作用，因為 https 頁面的 `'self'` 不符合 http URL，HSTS 也已把導覽改成 https。不選「只在開發環境拿掉這個指令」：那樣 E2E 測試檢查的 CSP 就與部署的不同。

## 後量子密碼

selah 用到密碼學的地方與做法：

| 用途                                                               | 演算法                    | 做法                                                                                                                                                                                                | 有後量子方案時的替換方式                                                                                      |
| ------------------------------------------------------------------ | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Client 到反向 proxy 的 TLS key exchange                            | `X25519MLKEM768`，TLS 1.3 | Caddy 以預設設定啟用；client 不支援時退回 X25519。                                                                                                                                                  | 已使用後量子方案。                                                                                            |
| API server 到 PostgreSQL、SMTP、S3 與 provider 的 TLS key exchange | 同上                      | rustls 加 aws-lc-rs 預設提出 `X25519MLKEM768`；對方支援時才使用，否則用 X25519。PostgreSQL 的預設設定不啟用它；參考部署中 API server 與 PostgreSQL 在同一台主機的內部網路。Spike 沒有驗證這些連線。 | 對方啟用後自動使用；selah 不用修改。                                                                          |
| TOTP secret 的加密                                                 | XChaCha20-Poly1305        | 不改：256-bit 對稱金鑰在量子電腦下仍有 128-bit 強度。selah 的對稱金鑰都用 256 bits。                                                                                                                | 不需要替換。                                                                                                  |
| 密碼、token 與檔案的 hash                                          | Argon2id、SHA-256         | 不改，理由同上。Token 是 256-bit 亂數。                                                                                                                                                             | 不需要替換。                                                                                                  |
| TLS 憑證                                                           | ECDSA、RSA                | 由反向 proxy 與憑證機構決定。                                                                                                                                                                       | 憑證機構發行後量子憑證後，維運者更新反向 proxy；selah 不用修改。                                              |
| Image 的簽署、SBOM 與 provenance                                   | ECDSA（cosign keyless）   | Release workflow 簽署。                                                                                                                                                                             | 修改 release workflow，下一個發行版生效；教會的資料不用轉換，自架指南更新驗證的指令。                         |
| Tauri App 的更新簽章                                               | Ed25519                   | Tauri updater 以 App 內的公鑰驗證。                                                                                                                                                                 | 先發行一個以舊金鑰簽署、內含新公鑰的發行版；成員更新到它之後才完成替換。                                      |
| Provider 的 ID token                                               | 由 provider 決定          | Server 依 provider 公布的金鑰與演算法驗證。                                                                                                                                                         | Provider 改用後，server 更新 library 即可。                                                                   |
| Passkey                                                            | ECDSA、Ed25519、RSA       | 演算法在成員登錄 passkey 時由 server 與裝置協商。                                                                                                                                                   | Server 把後量子演算法加入接受的清單；之後登錄的 passkey 使用它，既有的 passkey 到成員重新登錄前仍用原演算法。 |

最後五列還沒有可用的後量子方案。

規則：

1. 自架指南的反向 proxy 設定不停用 `X25519MLKEM768`，最低的 TLS 版本是 1.2。
2. `backend/` 的 TLS 與密碼學只用 rustls 與 aws-lc-rs，不用 OpenSSL。
3. 每次發行前的資安 review 檢查上表最後五列；有可用的後量子簽章（ML-DSA，FIPS 204）時依該列的替換方式改用。
4. 演算法要能替換而不必一次轉換所有資料：每個儲存的 hash 與密文都帶有演算法、參數與金鑰版本，所以 server 能同時驗證新舊兩種，並在成員下次登入時改用新的。

Spike 的結果見[決定總表](decisions.md#後端)的「後量子密碼」列。

## 個人資料

selah 只存執行功能需要的個人資料，並且都留在教會的部署中。

| 資料               | 內容                                                                 | 保留期限                                              |
| ------------------ | -------------------------------------------------------------------- | ----------------------------------------------------- |
| 成員               | 顯示名稱、email、服事角色                                            | 到管理者移除成員                                      |
| 登入憑證與登入身分 | 密碼的 hash、passkey 的公鑰、加密的 TOTP secret、provider 的 subject | 到管理者移除成員                                      |
| 登入工作階段       | Token 的 hash、client 類型、user agent、時間                         | 到絕對逾時                                            |
| 邀請               | 受邀的 email、權限角色                                               | 邀請被接受、過期或撤銷後 30 天                        |
| 活動紀錄           | 成員 ID、動作、對象、動作的細節、時間                                | 5 年                                                  |
| 使用事件           | 成員 ID、事件種類、client 類型、client 的發行版、時間                | 25 個月；server 清除超過 13 個月的使用事件中的成員 ID |
| Log                | 成員 ID、route、status、時間                                         | 由維運者的 log 系統決定                               |

規則：

1. selah 不儲存成員的 IP。Log 不含 email、密碼、token、request body 與歌詞。
2. 管理者移除成員時，server 刪除該成員的帳號、登入工作階段、筆記，以及 `private` 與 `shared` 歌單，並清除使用事件中的成員 ID。
3. 該成員建立的 `church` 歌單、評論與問題回報保留，作者顯示為「已移除的成員」。活動紀錄保留成員 ID，不保留名稱與 email。
4. 保留期限的理由：活動紀錄用來追查幾年後才發現的資料外洩或竄改，5 年是台灣各行業的個人資料檔案安全維護辦法對軌跡資料常用的最低保存期限。使用事件的理由見[決定總表](decisions.md#後端)的「使用分析」列；分析成員個人的使用情形只需要最近一年，所以更舊的使用事件不保留成員 ID。

## 供應鏈

| 措施             | 規則                                                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 釘選依賴         | Rust 與 JavaScript 都提交 lockfile；CI 只依 lockfile 安裝                                                                     |
| 依賴更新         | Renovate 每週分組提出 PR；依賴的新版本發布 3 天後才採用；資安修補由人 review 後合併                                           |
| 安裝 script      | 只有列出的 npm 套件能執行安裝 script                                                                                          |
| Rust 依賴政策    | `cargo-deny`：已知弱點、允許的授權、禁用的 crate、只用 crates.io                                                              |
| 弱點掃描         | 依賴與 image 都掃描；有已有修補的 critical 或 high 弱點時 CI 失敗                                                             |
| GitHub Actions   | 以完整 commit SHA 釘選；每個 job 只有它需要的權限；workflow 經靜態稽核                                                        |
| SBOM             | 每個 image 一份 CycloneDX SBOM，附在 release 並 attest 到 image                                                               |
| Image 簽署       | Release workflow 以 cosign keyless 簽署每個 image；維運者升級前驗證簽章                                                       |
| Build provenance | 每個 image 與每個 Tauri App 安裝檔都有 SLSA provenance                                                                        |
| Tauri App 簽署   | 每個平台以該平台的機制簽署（macOS 另加 notarization）；Tauri updater 只安裝簽章正確的更新                                     |
| Secret 掃描      | CI、每次 push 前，以及 GitHub 的 push protection                                                                              |
| 弱點通報         | Repo 的 `SECURITY.md` 請通報者用 GitHub 的 private vulnerability reporting；修補期限見[非功能需求](README.md#資安a11y-與語系) |
| Repo 健康度      | OpenSSF Scorecard 每週執行                                                                                                    |

工具的選擇見[決定總表](decisions.md#建置與供應鏈)。

## ASVS 的偏離

本表列出設計階段已知的偏離，不是逐條對照的結果。第一個公開的發行版之前，資安 review 逐條對照 ASVS 5.0 level 2，並把新發現的偏離加入本表。

| 條文             | 要求                                                     | selah 的做法                                                    | 理由與補償措施                                                                                                                                                                                                                                                                                                 |
| ---------------- | -------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 6.3.3（level 2） | 每個帳號都要用多因素認證                                 | 管理者與編輯者必須用 MFA；`contributor` 與 `viewer` 可選用      | 需求方的決定，做法與 GitHub 相同：依權限要求 MFA。`contributor` 與 `viewer` 不能改曲庫與成員資料，能讀的只有所有成員都能讀的歌詞與樂譜檔。強制每位成員設定 MFA 會讓不熟悉的成員無法登入。補償措施：登入的 rate limit、外洩密碼檢查、可撤銷的登入工作階段、活動紀錄，以及每位成員都能自行啟用 passkey 或 TOTP。 |
| 7.5.1（level 2） | 改 email、MFA 設定等影響登入的帳號屬性前，要完整重新驗證 | 成員驗證後 15 分鐘內不用再驗證（[登入工作階段](#登入工作階段)） | 需求方的決定，做法與 GitHub 的 sudo mode 相同。補償措施：改 email 要經新 email 的確認並通知舊 email；每項敏感操作都寫入活動紀錄。                                                                                                                                                                              |

## 著作權

本節不是法律意見。

### 風險

台灣的教會唱的作品大多仍受著作權保護；公有領域的聖詩，其較新的譯本或編曲仍可能受保護。

| #   | selah 中的行為                                | 風險（著作權法）                                                                            |
| --- | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | 編輯者上傳買來的樂譜書的掃描檔                | 重製；買書本身不授權複製。                                                                  |
| 2   | 成員從 server 下載樂譜檔                      | 可能是公開傳輸：第 3 條的「公眾」包含「特定之多數人」，數百位成員的教會 server 可能算公眾。 |
| 3   | Client 把樂譜檔存到成員裝置                   | 每台裝置各一份重製。                                                                        |
| 4   | 編輯者輸入歌詞                                | 歌詞的重製。                                                                                |
| 5   | selah 專案在 image 或 demo 資料中附歌詞或樂譜 | 本專案向每間安裝的教會重製與散布作品。                                                      |

### 做法

1. Image、demo 資料與測試資料不含歌詞與樂譜檔，只用自創的作品或公有領域的英文原曲（不含後來的譯本）。每個曲庫從空的開始。
2. 執行 selah 的教會負責內容授權。自架指南與管理者第一次啟動的畫面說明：教會必須擁有所輸入歌詞與樂譜檔的授權，selah 專案不提供授權。
3. 只有登入的成員能讀歌詞與下載樂譜檔；selah 沒有公開連結。
4. 每個版本有版權聲明欄位，樂譜閱讀器與純歌詞檢視顯示它。

### 需要法律專業確認的項目

第一個公開的發行版之前，熟悉台灣著作權法與個人資料保護法的律師要確認：

1. 一間教會只限成員使用的 selah server 是否屬於第 3 條的「公眾」，使下載構成公開傳輸（風險 2）。
2. 台灣教會持有的授權（CCLI 與主要華語敬拜出版社）是否允許把掃描的樂譜檔放在教會 server，並存到成員裝置供離線使用（風險 1、3）。
3. 合理使用（第 52、65 條）或非營利演出的例外（第 55 條）是否涵蓋其中任何行為。本設計假設不涵蓋。
4. 自架指南與第一次啟動畫面的授權聲明用語。
5. 是否需要條款，把上傳內容的責任歸給執行 server 的教會。
6. 使用事件含成員 ID 與操作紀錄，預設開啟：依個人資料保護法，教會要如何告知成員，以及是否需要成員個別同意。
7. 活動紀錄保留 5 年、使用事件保留 25 個月是否符合個人資料保護法對教會的要求。
