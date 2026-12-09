# Review 檢查清單

## Code review 檢查清單

每個 PR 在合併前由 review 檢查以下各項。一項不符合時，PR 不合併。

1. 每個行為改變都依 [TDD 流程](code.md#tdd-流程)寫了測試。修 bug 的 PR 有 regression 測試。測試依[各種測試](code.md#各種測試)的規則。PR 修改的模組有存活的 mutant 時，PR 已依 [Mutation testing](code.md#mutation-testing) 補上發現它的測試。
2. 修改依照[後端分層](../architecture.md#後端分層)、[bounded context](../architecture.md#bounded-context-在程式中的位置)與[前端分層](../architecture.md#前端分層)的規則。
3. 程式碼依[程式設計](code.md#程式設計)的規範。
4. 每個錯誤依[錯誤處理](../architecture.md#錯誤處理)的表對應。500 與 503 回應不含內部細節。
5. 修改沒有降低 coverage 門檻或略過測試。
6. 文件依[文件](docs.md)規則。實作偏離設計時，同一個 PR 已修改設計文件與決定總表。
7. Branch、commit message 與 PR title 依 [Git 與 PR](git.md) 的規則：type 依修改的效果選擇，破壞性修改有標示，沒有手動修改的版本號或 `CHANGELOG.md`，issue 太大時已拆分。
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
2. 每次發行前：檢查 [threat model](../security.md#threat-model) 的每一列。
3. 第一個公開的發行版之前：逐條對照 ASVS 5.0 level 2（[ASVS 的偏離](../security.md#asvs-的偏離)）。

### 檢查項目

1. 每個新的 use case 都檢查授權 policy。列表查詢在 SQL 套用同樣的規則。測試涵蓋每個權限角色。
2. 輸入依[輸入驗證](../security.md#輸入驗證)的規則驗證。
3. SQL 只用 sqlx 的 `query!` 系列 macro。程式碼不以字串組合 SQL。
4. Secret 用 secrecy 的型別，不寫進 log 或錯誤回應。
5. 錯誤回應與 log 不洩漏密碼、token、個人資料或內部細節。
6. 密碼學只用[決定總表](../decisions.md#後端)選定的 library 與參數。程式碼不自己實作密碼學演算法。
7. 新的依賴有必要，且持續維護。
8. 個人資料依[個人資料](../security.md#個人資料)的規則保留與刪除。
9. 修改產生新的攻擊面時，[threat model](../security.md#threat-model) 已加入對應的列。

#6 把本清單放進 PR 範本。
