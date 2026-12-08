# selah 的功能

專案骨架（#4）完成前，selah 沒有可執行的 app。開發者與 AI 使用的是 GitHub 上顯示的 `docs/` 與 `AGENTS.md`。

| Feature file | 涵蓋的內容 |
| --- | --- |
| [design-docs.md](design-docs.md) | `docs/architecture/` 的設計文件與決定總表：導覽、連結、圖表與 spike |
| [conventions.md](conventions.md) | 開發規範：從 `AGENTS.md` 找到每條規範，以及檢查它的工具或 review 項目 |

所有情境需要的狀態：

- 一個要驗證的 commit 已 checkout 在 worktree 中。
- `gh` 已登入可讀本 repo 的帳號。

執行任何情境的規則：

- 指令都在 worktree 的根目錄執行。
- 啟動、操作與證據的寫法依 `.claude/skills/verify-selah-docs/SKILL.md`。
