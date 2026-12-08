## s10x

This repo uses s10x. Each issue moves through build and ship. The AI stops only at cards that need a person. Run an issue with `/s10x:next <issue number>`. Before you write docs, commit messages or code comments, or post text to an issue or PR, run the `s10x:writing` skill and follow it. Add instructions for one stage under a `## s10x: <stage>` heading, such as `## s10x: build`. `s10x init` leaves those sections alone.

## 開發規範

selah 的每條開發規範與檢查它的工具寫在 [`docs/architecture/conventions.md`](docs/architecture/conventions.md)。開始寫程式、測試、文件或 commit 之前，讀對應的一節：

- 開發採 TDD。Unit、integration、E2E 與 regression 測試都持續維護：[TDD 流程](docs/architecture/conventions.md#tdd-流程)、[各種測試](docs/architecture/conventions.md#各種測試)。
- `domain` 與 `application` 的 line coverage 至少 99%，全專案至少 95%，低於門檻時 CI 失敗：[各種測試](docs/architecture/conventions.md#各種測試)。
- Mutation testing 以排程執行，不擋合併：[Mutation testing](docs/architecture/conventions.md#mutation-testing)。
- 程式結合 OOP 與 functional programming 的優點，減少 side effect，遵守 Clean Code：[程式設計](docs/architecture/conventions.md#程式設計)規範 4 到 10。
- 非必要不寫 comment：[程式設計](docs/architecture/conventions.md#程式設計)規範 11。
- 不寫巢狀的 `if` 與巢狀的迴圈：[程式設計](docs/architecture/conventions.md#程式設計)規範 8。
- Format 與 lint 的每個警告都是錯誤：[程式設計](docs/architecture/conventions.md#程式設計)規範 1 到 3。
- 文件遵守 Controlled Language 原則與 selah 的補充規則：[文件](docs/architecture/conventions.md#文件)。
- Commit message 與 PR title 嚴格遵守 Conventional Commits，branch 採 trunk-based：[Git 與 PR](docs/architecture/conventions.md#git-與-pr)。
- 發版與版本號由 release-please 自動產生：[發版](docs/architecture/conventions.md#發版)。
- 每個 PR 經過 code review，屬於特定類型的 PR 另經資安 review：[code review 檢查清單](docs/architecture/conventions.md#code-review-檢查清單)、[資安 review 檢查清單](docs/architecture/conventions.md#資安-review-檢查清單)。
