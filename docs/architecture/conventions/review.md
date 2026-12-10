# Review 檢查清單

## Code review 檢查清單

每個 PR 在合併前由 review 檢查以下各項。一項不符合時，PR 不合併。

1. 每個行為改變都依 [TDD 流程](code.md#tdd-流程)寫了測試。測試依[各種測試](code.md#各種測試)的規則。PR 修改的模組有存活的 mutant 時，PR 已依 [Mutation testing](code.md#mutation-testing) 補上發現它的測試。
2. 修改依照[後端分層](../architecture.md#後端分層)、[bounded context](../architecture.md#bounded-context-在程式中的位置)與[前端分層](../architecture.md#前端分層)的規則。
3. 程式碼依[程式設計](code.md#程式設計)的規範。
4. 錯誤依[錯誤處理](../architecture.md#錯誤處理)的表與規則處理。
5. 修改沒有降低 coverage 門檻或略過測試。
6. 文件依[文件](docs.md)規則。
7. Branch、commit message 與 PR title 依 [Git 與 PR](git.md) 的規則。
8. PR 屬於[資安 review](#資安-review-檢查清單) 列出的類型時，資安 review 已完成。

## 資安 review 檢查清單

下列時候進行資安 review：

1. PR 的修改屬於 [PR 範本](../../../.github/pull_request_template.md)列出的任一類型時：review 檢查範本的每個檢查項目。
2. 每次發行前：檢查 [threat model](../security.md#threat-model) 的每一列。
3. 第一個公開的發行版之前：逐條對照 ASVS 5.0 level 2（[ASVS 的偏離](../security.md#asvs-的偏離)）。
