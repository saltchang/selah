## 資安 review

修改屬於下列任一類型時，勾選該類型。勾選任一類型的 PR 經過資安 review 才合併（[review 檢查清單](https://github.com/saltchang/selah/blob/main/docs/architecture/conventions/review.md)）。

- [ ] 認證、登入工作階段、登入憑證或 MFA
- [ ] 權限角色、授權 policy 或可見範圍
- [ ] 輸入的解析、檔案上傳或下載
- [ ] SQL、migration 或資料庫 role
- [ ] HTTP 安全標頭、CSP、CORS 或 cookie
- [ ] 密碼學或 secret
- [ ] 新增或升級主要版本的依賴
- [ ] GitHub Actions 的 workflow
- [ ] 個人資料、使用分析或離線儲存

資安 review 確認下列各項，並勾選符合的項目：

- [ ] 每個新的 use case 都檢查授權 policy。列表查詢在 SQL 套用同樣的規則。測試涵蓋每個權限角色。
- [ ] 輸入依[輸入驗證](https://github.com/saltchang/selah/blob/main/docs/architecture/security.md#輸入驗證)的規則驗證。
- [ ] SQL 只用 sqlx 的 `query!` 系列 macro。
- [ ] Secret 用 secrecy 的型別，不寫進 log 或錯誤回應。
- [ ] 密碼學只用[決定總表](https://github.com/saltchang/selah/blob/main/docs/architecture/decisions.md#後端)選定的 library 與參數。
- [ ] 新的依賴有必要，且持續維護。
- [ ] 個人資料依[個人資料](https://github.com/saltchang/selah/blob/main/docs/architecture/security.md#個人資料)的規則保留與刪除。
- [ ] 修改產生新的攻擊面時，[threat model](https://github.com/saltchang/selah/blob/main/docs/architecture/security.md#threat-model) 已加入對應的列。
