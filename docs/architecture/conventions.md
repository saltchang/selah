# 開發規範

本文件只寫工具無法檢查、要靠判斷的規範。Review 以文末的[code review 檢查清單](#code-review-檢查清單)與[資安 review 檢查清單](#資安-review-檢查清單)檢查它們。

Format、lint、型別、coverage 是否達到門檻與 commit 格式由工具檢查，規則寫在工具的設定檔，不寫在本文件。Pre-commit hook 或 CI 失敗時，依工具的訊息修正程式碼。工具與負責設定它的 issue 見[工具檢查的規範](decisions.md#工具檢查的規範)。

## 程式設計

1. 程式結合 OOP 與 functional programming 的優點，寫法依[架構文件的表](architecture.md#oop-與-functional-programming)：值不可變，規則寫成純函式，狀態改變回傳新的值，對外的邊界用 trait 或介面加組合，不用繼承。
2. Side effect 只在 `infrastructure` 的 adapter、`server` 與 client 的進入點發生。`domain` 與 `application` 從 port 取得時間、ID 與外部資料。
3. 非必要盡量不寫巢狀的 `if` 與巢狀的迴圈。優先用 early return、guard、`match`，或 iterator 與 combinator。
4. 一個函式只做一件事。
5. 每個狀態只有一個擁有者，每件事只有一種做法。修改不複製已有的程式碼。
6. 程式中的名稱用[術語表](README.md#術語表)的程式名稱。新概念先加入術語表。
7. 非必要不寫 comment。需要 comment 時，先改命名或結構，讓程式碼表達同樣的意思。只有三種 comment 可以留下：程式碼無法表達的外部限制（附連結）、`shortcut:` 開頭的已知限制，以及公開 API 的文件。
8. 需要關掉一條 lint 規則時，只關掉一處，並寫出原因。

## 測試策略

### TDD 流程

每個行為改變都依以下順序進行：

1. 寫一個描述新行為的測試。執行它，確認它因為缺少這個行為而失敗。
2. 寫讓這個測試通過的最少程式碼。
3. 在測試保持通過的情況下重構。
4. 重複步驟 1 到 3，直到 issue 的每個 completion condition 都有測試。

修 bug 時，步驟 1 的測試是重現這個 bug 的 regression 測試。只改結構、不改行為時，先確認測試涵蓋要保持不變的行為，缺少的先補上。

### 各種測試

| 種類 | 範圍 | 寫法 | 門檻 |
| --- | --- | --- | --- |
| Unit | 後端的 `domain` 與 `application`；前端的 `frontend/packages/core` | 一個測試只檢查一個行為。Use case 的測試以記憶體中的假 port 代替 adapter；時鐘與 ID 也由假 port 提供。 | `domain` 與 `application` 的 line coverage 至少 99% |
| Integration | 後端的 `infrastructure` 與 `api`；前端的 adapter 與 `ui` 元件 | Adapter 的測試連真的 PostgreSQL。`api` 的測試依 `openapi/` 檢查 response。元件的測試以角色與名稱找元素，像使用者一樣操作。 | 全專案的 line coverage 至少 95% |
| E2E | 每個功能的主要流程與離線流程 | 操作 container image、PostgreSQL 與 web client 組成的完整系統，並檢查每個畫面的 a11y。 | 全部通過，沒有 WCAG 2.2 AA 的違規 |
| Regression | 每個修好的 bug | 在能重現 bug 的最低層級寫測試，測試名稱含 issue 編號。Regression 測試不刪除。 | 在修正之前的 commit 上，這個測試失敗 |

規則：

1. 測試不連外部網路服務。第三方 provider 與 SMTP 服務由假 server 代替。
2. 不穩定的測試視為失敗。發現時立即修正它。

### Mutation testing

Mutation testing 故意改動程式碼，檢查測試能否發現改動。範圍是後端的 `domain` 與 `application`，以及 `frontend/packages/core`。存活的 mutant 代表測試缺少斷言；下一個修改該模組的 PR 補上發現它的測試。

## 文件

文件遵守 `s10x:writing` skill 的 Controlled Language 原則。本節只寫 selah 的補充規則：

1. 文件用臺灣正體中文寫。程式碼、指令與識別字維持原文。
2. 概念的名稱用[術語表](README.md#術語表)中的名稱。
3. 一條規則只寫在一個地方，其他地方用連結。
4. 文件只寫系統設計與架構的決定：元件、邊界、協定、資料的擁有者與數字。一個 issue 的實作者能自己決定的細節（函式名稱、檔案路徑、指令、library 的設定值）不寫。部署外看得到的介面屬於設計，所以文件寫出它們的值：HTTP 標頭、端點、metric 名稱、`selah` 的子指令、頂層目錄與密碼學參數。
5. 技術決定記在[決定總表](decisions.md)，每項一列。selah 不寫 ADR。
6. 實作要偏離設計時，先修改設計文件與決定總表。

## Git 與 PR

### Branch 策略

selah 用 trunk-based development：

1. `main` 是唯一的長期 branch。`main` 的每個 commit 都能建置與部署。
2. 每個 issue 一個短期 branch 與一個 PR。PR 以 squash merge 合併，所以 PR title 成為 `main` 上的 commit message。
3. Issue 太大時，拆成每個都能獨立合併的 issue。

### Conventional Commits

Commit message 與 PR title 都遵守 [Conventional Commits 1.0](https://www.conventionalcommits.org/en/v1.0.0/)：`<type>(<scope>): <描述>`。Type 決定 release-please 的下一個版本號，所以依修改的效果選擇：

| Type | 用在 | 版本號 |
| --- | --- | --- |
| `feat` | 成員或維運者看得到的新功能 | minor |
| `fix` | 修正 bug | patch |
| `perf` | 不改行為的效能改善 | patch |
| `refactor` | 不改行為的結構修改 | 不變 |
| `test`、`docs`、`build`、`ci`、`chore` | 只改測試、文件、建置與依賴、workflow，或其他不影響發行版的檔案 | 不變 |
| `revert` | 撤回先前的 commit | 依被撤回的 commit |

規則：

1. Scope 是修改所在的區域，只用 [Commit 檢查](decisions.md#程式碼品質)列允許的值，如 `backend`、`web` 或 `openapi`。修改跨越多個區域，或只改根目錄的檔案時，省略 scope。
2. 描述用臺灣正體中文，不以句號結尾。
3. 破壞性修改在 type 或 scope 後加 `!`，並在 footer 寫 `BREAKING CHANGE:` 與說明。破壞性修改包括 API 的破壞性修改、移除或改名的設定 key，以及上一個發行版無法在其上執行的 migration。
4. 開發者不手動打 tag，也不手動修改版本號與 `CHANGELOG.md`。流程見[發版](operations.md#發版)。

## Code review 檢查清單

每個 PR 在合併前由 review 檢查以下各項。一項不符合時，PR 不合併。

1. 每個行為改變都依 [TDD 流程](#tdd-流程)寫了測試。修 bug 的 PR 有 regression 測試。測試依[各種測試](#各種測試)的規則。PR 修改的模組有存活的 mutant 時，PR 已依 [Mutation testing](#mutation-testing) 補上發現它的測試。
2. 修改依照[後端分層](architecture.md#後端分層)、[bounded context](architecture.md#bounded-context-在程式中的位置)與[前端分層](architecture.md#前端分層)的規則。
3. 程式碼依[程式設計](#程式設計)的規範。
4. 每個錯誤依[錯誤處理](architecture.md#錯誤處理)的表對應。500 與 503 回應不含內部細節。
5. 修改沒有降低 coverage 門檻或略過測試。
6. 文件依[文件](#文件)規則。實作偏離設計時，同一個 PR 已修改設計文件與決定總表。
7. Branch、commit message 與 PR title 依 [Git 與 PR](#git-與-pr) 的規則：type 依修改的效果選擇，破壞性修改有標示，沒有手動修改的版本號或 `CHANGELOG.md`，issue 太大時已拆分。
8. PR 屬於[資安 review](#資安-review-檢查清單) 列出的類型時，資安 review 已完成。

## 資安 review 檢查清單

### 何時進行

1. 修改屬於下列任一類型的 PR：
   - 認證、登入工作階段、登入憑證或 MFA；
   - 權限角色、授權 policy 或可見範圍；
   - 輸入的解析、檔案上傳或下載；
   - SQL、migration 或資料庫 role；
   - HTTP 安全標頭、CSP、CORS 或 cookie；
   - 密碼學或 secret；
   - 新增或升級主要版本的依賴；
   - GitHub Actions 的 workflow；
   - 個人資料、使用分析或離線儲存。
2. 每次發行前：檢查 [threat model](security.md#threat-model) 的每一列。
3. 第一個公開的發行版之前：逐條對照 ASVS 5.0 level 2（[ASVS 的偏離](security.md#asvs-的偏離)）。

### 檢查項目

1. 每個新的 use case 都檢查授權 policy。列表查詢在 SQL 套用同樣的規則。測試涵蓋每個權限角色。
2. 輸入依[輸入驗證](security.md#輸入驗證)的規則驗證。
3. SQL 只用 sqlx 的 `query!` 系列 macro。程式碼不以字串組合 SQL。
4. Secret 用 secrecy 的型別，不寫進 log 或錯誤回應。
5. 錯誤回應與 log 不洩漏密碼、token、個人資料或內部細節。
6. 密碼學只用[決定總表](decisions.md#後端)選定的 library 與參數。程式碼不自己實作密碼學演算法。
7. 新的依賴有必要，且持續維護。
8. 個人資料依[個人資料](security.md#個人資料)的規則保留與刪除。
9. 修改產生新的攻擊面時，[threat model](security.md#threat-model) 已加入對應的列。

#6 把本清單放進 PR 範本。
