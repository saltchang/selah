## s10x

This repo uses s10x. Each issue moves through build and ship. The AI stops only at cards that need a person. Run an issue with `/s10x:next <issue number>`. Before you write docs, commit messages or code comments, or post text to an issue or PR, run the `s10x:writing` skill and follow it. Add instructions for one stage under a `## s10x: <stage>` heading, such as `## s10x: build`. `s10x init` leaves those sections alone.

## 開發規範

寫程式、測試、文件或 commit 之前，讀 [`docs/architecture/conventions.md`](docs/architecture/conventions.md) 的對應一節。它只寫工具無法檢查的規範；format、lint、coverage 門檻與 commit 格式由工具檢查，pre-commit hook 或 CI 失敗時依工具的訊息修正。

- 開發採 TDD，並維護 unit、integration、E2E 與 regression 測試：[測試策略](docs/architecture/conventions.md#測試策略)。
- 結合 OOP 與 functional programming 的優點，減少 side effect，遵守 Clean Code；非必要盡量不寫巢狀的 `if` 與迴圈：[程式設計](docs/architecture/conventions.md#程式設計)。
- 非必要不寫 comment：[程式設計](docs/architecture/conventions.md#程式設計)規範 7。
- 文件遵守 Controlled Language 原則與 selah 的補充規則：[文件](docs/architecture/conventions.md#文件)。
- 依修改的效果選 Conventional Commits 的 type，branch 採 trunk-based，不手動打 tag 或修改版本號：[Git 與 PR](docs/architecture/conventions.md#git-與-pr)。
- 每個 PR 經過 code review，特定類型的 PR 另經資安 review：[code review 檢查清單](docs/architecture/conventions.md#code-review-檢查清單)、[資安 review 檢查清單](docs/architecture/conventions.md#資安-review-檢查清單)。
