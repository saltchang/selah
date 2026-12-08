# 開發規範

本文件只寫專案骨架用到的規範。其他規範由需要它的 issue 加入本文件。每條規範都寫出檢查它的工具、設定或 review 項目。工具的選擇與考慮過的選項見[決定總表](decisions.md#程式碼品質)。

檢查的執行位置：

| 位置 | 執行的檢查 | 建立的 issue |
| --- | --- | --- |
| pre-commit hook | format、lint | #5 |
| CI | format、lint、型別檢查、測試、coverage 門檻、分層檢查、Conventional Commits、資安掃描 | #4、#5、#6 |
| 排程的 workflow | mutation testing | #5 |
| Review | [code review 檢查清單](#code-review-檢查清單)、[資安 review 檢查清單](#資安-review-檢查清單) | 本文件 |

CI 的任何一項檢查失敗時，PR 不能合併進 `main`。

## 程式設計

| # | 規範 | 檢查 |
| --- | --- | --- |
| 1 | Rust 程式碼以 rustfmt 排版，TypeScript、JSON、YAML 與 Markdown 以 Prettier 排版。 | `cargo fmt --check`、`prettier --check` |
| 2 | Lint 的每個警告都是錯誤。Rust 啟用 Clippy 的 `pedantic` 群組。TypeScript 啟用 oxlint 的 type-aware 規則，以及 `react`、`jsx-a11y` 與 `typescript` plugin。 | Clippy 以 `-D warnings` 執行；oxlint 以 `--type-aware --deny-warnings` 執行。前端語言暫用 TypeScript 5.9 時，type-aware 規則改由 typescript-eslint 執行（[決定總表](decisions.md#程式碼品質)） |
| 3 | 程式碼不關掉 lint 規則。真的需要例外時，Rust 用 `#[expect(<lint>, reason = "<原因>")]`，TypeScript 的 disable 註解寫出原因。 | Clippy 的 `allow_attributes` 與 `allow_attributes_without_reason`；[review 第 8 項](#code-review-檢查清單) |
| 4 | 程式結合 OOP 與 functional programming 的優點，寫法依[架構文件的表](architecture.md#oop-與-functional-programming)：值不可變，規則寫成純函式，狀態改變回傳新的值，對外的邊界用 trait 或介面加組合，不用繼承。 | [Review 第 3 項](#code-review-檢查清單) |
| 5 | Side effect 只在 `infrastructure` 的 adapter、`server` 與 client 的進入點發生。`domain` 與 `application` 不做 I/O，不讀時鐘，不產生亂數；它們從 port 取得這些值。 | #5 的分層檢查（`cargo tree`、dependency-cruiser）；[review 第 3 項](#code-review-檢查清單) |
| 6 | TypeScript 的 `domain` 型別與函式參數是 `readonly`。 | 參數：oxlint 的 `typescript/prefer-readonly-parameter-types`；型別宣告：[review 第 3 項](#code-review-檢查清單) |
| 7 | 非測試的 Rust 程式碼不呼叫 `unwrap`、`expect` 或 `panic!`。錯誤依[錯誤處理](architecture.md#錯誤處理)以 `Result` 回傳。 | Clippy 的 `unwrap_used`、`expect_used`、`panic` |
| 8 | 程式碼不寫巢狀的 `if` 或巢狀的迴圈。改用 early return、guard、`match`，或 iterator 與 combinator。 | Clippy 的 `excessive_nesting`、`collapsible_if`、`collapsible_else_if`；oxlint 的 `max-depth`、`max-nested-callbacks`、`no-else-return` |
| 9 | 一個函式只做一件事。函式的長度、參數個數與複雜度有上限。 | Clippy 的 `too_many_lines`、`too_many_arguments`、`cognitive_complexity`；oxlint 的 `max-lines-per-function`、`max-params`、`complexity` |
| 10 | 程式中的名稱用[術語表](README.md#術語表)的程式名稱。同一個概念只有一個名稱。 | [Review 第 4 項](#code-review-檢查清單) |
| 11 | 非必要不寫 comment。需要 comment 時，先改命名或結構，讓程式碼表達同樣的意思。只有三種 comment 可以留下：程式碼無法表達的外部限制（附連結）、`shortcut:` 開頭的已知限制，以及公開 API 的文件。程式碼中不留被註解掉的程式碼。 | [Review 第 5 項](#code-review-檢查清單) |
| 12 | 型別系統表達的規則不寫成執行期檢查。TypeScript 不用 `any`、`@ts-ignore` 與非必要的型別斷言；`switch` 處理每個值。 | oxlint 的 `typescript/no-explicit-any`、`typescript/ban-ts-comment`、`typescript/switch-exhaustiveness-check` |

## 測試策略

### TDD 流程

每個行為改變都依以下順序進行：

1. 寫一個描述新行為的測試。執行它，確認它因為缺少這個行為而失敗。
2. 寫讓這個測試通過的最少程式碼。
3. 在測試保持通過的情況下重構。
4. 重複步驟 1 到 3，直到 issue 的每個 completion condition 都有測試。

修 bug 時，步驟 1 的測試是重現這個 bug 的 regression 測試。只改結構、不改行為時，先確認測試涵蓋要保持不變的行為，缺少的先補上。

檢查：[review 第 1 項](#code-review-檢查清單)。

### 各種測試

| 種類 | 範圍 | 寫法 | 工具 | 門檻 |
| --- | --- | --- | --- | --- |
| Unit | 後端的 `domain` 與 `application`；前端的 `frontend/packages/core` | 一個測試只檢查一個行為。Use case 的測試以記憶體中的假 port 代替 adapter。時鐘與 ID 由假 port 提供，測試不 sleep。多組輸入用 table-driven 的寫法。 | cargo-nextest、Vitest | `domain` 與 `application` 的 line coverage 至少 99% |
| Integration | 後端的 `infrastructure` 與 `api`；前端的 adapter 與 `ui` 元件 | Adapter 的測試連真的 PostgreSQL（18 與 19，`#[sqlx::test]`）。`api` 的測試以 contract test 依 `openapi/` 檢查每個 response。元件的測試以 Testing Library 操作，以角色與名稱找元素。 | cargo-nextest、Vitest、Testing Library | 全專案的 line coverage 至少 95% |
| E2E | 每個功能的主要流程與離線流程 | Playwright 操作 container image、PostgreSQL 與 web client 組成的完整系統。每個畫面以 axe 檢查 a11y。 | Playwright、`@axe-core/playwright` | 全部通過；axe 沒有 WCAG 2.2 AA 的違規 |
| Regression | 每個修好的 bug | 在能重現 bug 的最低層級寫測試，測試名稱含 issue 編號。Regression 測試不刪除。 | 同該層級的工具 | 在修正之前的 commit 上，這個測試失敗 |

規則：

1. Coverage 以 cargo-llvm-cov 與 Vitest 的 v8 coverage 量測 line coverage。產生的程式碼（`frontend/packages/api-client`）與測試程式碼不計入。
2. Coverage 低於門檻時 CI 失敗（#5）。
3. 不穩定的測試視為失敗。CI 不自動重試測試。
4. 測試不連外部網路服務。第三方 provider 與 SMTP 服務由假 server 代替。

檢查：規則 1 與 2 由 CI 的 coverage 門檻檢查（#5）。規則 3 由 cargo-nextest、Vitest 與 Playwright 的重試次數設為 0 檢查（#4）。規則 3 與 4 另由 [review 第 1 項](#code-review-檢查清單)檢查。

### Mutation testing

| 範圍 | 工具 | 執行 |
| --- | --- | --- |
| 後端的 `domain` 與 `application` crate | cargo-mutants | 排程的 workflow 每週執行，留下報告，不擋合併（#5） |
| `frontend/packages/core` | StrykerJS 的 Vitest runner | 同上 |

存活的 mutant 代表測試缺少斷言。下一個修改該模組的 PR 補上殺死它的測試。

檢查：排程的 workflow 的報告（#5）；[review 第 1 項](#code-review-檢查清單)。

## 文件

文件遵守 `s10x:writing` skill 的 Controlled Language 原則。本節只寫 selah 的補充規則：

1. 文件用臺灣正體中文寫。程式碼、指令與識別字維持原文。
2. 概念的名稱用[術語表](README.md#術語表)中的名稱。
3. 一條規則只寫在一個地方，其他地方用連結。
4. 文件只寫系統設計與架構的決定：元件、邊界、協定、資料的擁有者與數字。一個 issue 的實作者能自己決定的細節（函式名稱、檔案路徑、指令、library 的設定值）不寫。部署外看得到的介面屬於設計，所以文件寫出它們的值：HTTP 標頭、端點、metric 名稱、`selah` 的子指令、頂層目錄與密碼學參數。
5. 技術決定記在[決定總表](decisions.md)，每項一列。selah 不寫 ADR。
6. 實作要偏離設計時，先修改設計文件與決定總表。

檢查：[review 第 9 項](#code-review-檢查清單)；`.claude/skills/verify-selah-docs` 檢查連結、anchor 與 Mermaid 圖。

## Git 與 PR

### Branch 策略

selah 用 trunk-based development：

1. `main` 是唯一的長期 branch。每個 commit 都能建置與部署。
2. 每個 issue 一個短期 branch，從最新的 `main` 建立。Branch 名稱是 `s10x/<issue 編號>`。
3. 變更只經由 PR 進入 `main`，以 squash merge 合併。PR title 成為 `main` 上的 commit message。
4. 一個 PR 只做一個 issue。Issue 太大時，拆成每個都能獨立合併的 issue。
5. 合併後刪除 branch。

檢查：`main` 的 ruleset 只允許以 PR 的 squash merge 修改 `main`，並要求必要檢查通過（#5 加入必要檢查）。Repo 設定在合併後刪除 branch。

### Conventional Commits

Commit message 與 PR title 都嚴格遵守 [Conventional Commits 1.0](https://www.conventionalcommits.org/en/v1.0.0/)。格式是 `<type>(<scope>): <描述>`。

| Type | 用在 | release-please 的版本號 |
| --- | --- | --- |
| `feat` | 成員或維運者看得到的新功能 | minor |
| `fix` | 修正 bug | patch |
| `perf` | 不改行為的效能改善 | patch |
| `refactor` | 不改行為的結構修改 | 不變 |
| `test` | 只改測試 | 不變 |
| `docs` | 只改文件 | 不變 |
| `build` | 建置、依賴與 container image | 不變 |
| `ci` | GitHub Actions 的 workflow | 不變 |
| `chore` | 其他不影響發行版的修改 | 不變 |
| `revert` | 撤回先前的 commit | 依被撤回的 commit |

Scope 是修改的頂層區域：

| Scope | 區域 |
| --- | --- |
| `backend` | `backend/` |
| `web` | `frontend/apps/web` |
| `app` | `frontend/apps/app` |
| `core`、`ui`、`api-client`、`offline`、`i18n` | `frontend/packages/` 下同名的 package |
| `openapi` | `openapi/` |
| `deploy` | `deploy/` |
| `architecture`、`features`、`self-hosting` | `docs/` 下同名的目錄 |
| `deps` | 只更新依賴 |

規則：

1. Type 與 scope 用英文小寫。描述用臺灣正體中文，不以句號結尾。
2. 修改跨越多個區域，或只改根目錄的檔案時，省略 scope。
3. 破壞性修改在 type 或 scope 後加 `!`，並在 footer 寫 `BREAKING CHANGE:` 與說明。破壞性修改包括 oasdiff 報告的 API 破壞性修改、移除或改名的設定 key，以及上一個發行版無法在其上執行的 migration。

檢查：CI 以 commitlint 檢查 PR 中的每個 commit message 與 PR title（#4）。commitlint 的 `type-enum` 與 `scope-enum` 只允許上面兩張表的 type 與 scope。

### 發版

release-please 依 Conventional Commits 決定版本號與 `CHANGELOG.md`，流程見[發版](operations.md#發版)。開發者不手動打 tag，也不手動修改版本號與 `CHANGELOG.md`。

檢查：release workflow 只由合併 release PR 觸發（#8）。

## Code review 檢查清單

每個 PR 在合併前由 review 檢查以下各項。一項不符合時，PR 不合併。

1. 每個行為改變都有測試，測試先於程式碼寫成。修 bug 的 PR 有 regression 測試。測試依[各種測試](#各種測試)的規則。
2. 修改依照[後端分層](architecture.md#後端分層)、[bounded context](architecture.md#bounded-context-在程式中的位置)與[前端分層](architecture.md#前端分層)的規則。
3. 程式碼依[程式設計](#程式設計)規範 4 到 6。
4. 名稱用術語表的程式名稱。新概念先加入術語表。
5. 每個新的 comment 都屬於[程式設計](#程式設計)規範 11 允許的三種。
6. 每個錯誤依[錯誤處理](architecture.md#錯誤處理)的表對應。500 與 503 回應不含內部細節。
7. 每個狀態只有一個擁有者，每件事只有一種做法。修改沒有複製已有的程式碼。
8. 修改沒有關掉 lint 規則、降低 coverage 門檻或略過測試。
9. 文件依[文件](#文件)規則。實作偏離設計時，同一個 PR 已修改設計文件與決定總表。
10. PR 屬於[資安 review](#資安-review-檢查清單) 列出的類型時，資安 review 已完成。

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
4. Secret 用 secrecy 的型別，不寫進 log、錯誤回應或 repo。
5. 錯誤回應與 log 不洩漏密碼、token、個人資料或內部細節。
6. 密碼學只用[決定總表](decisions.md#後端)選定的 library 與參數。程式碼不自己實作密碼學演算法。
7. 新的依賴有必要性、持續維護，且授權在允許的清單中。
8. Workflow 的 action 以完整 commit SHA 釘選，每個 job 只有它需要的權限。
9. 個人資料依[個人資料](security.md#個人資料)的規則保留與刪除。
10. 修改產生新的攻擊面時，[threat model](security.md#threat-model) 已加入對應的列。

檢查：#6 把本清單放進 PR 範本，並以掃描工具在 CI 檢查第 4、7、8 項。
