# Git 與 PR

## Branch 策略

selah 用 trunk-based development：

1. `main` 是唯一的長期 branch。`main` 的每個 commit 都能建置與部署。
2. 每個 issue 一個短期 branch 與一個 PR。PR 以 squash merge 合併，所以 PR title 成為 `main` 上的 commit message。
3. Issue 太大時，拆成每個都能獨立合併的 issue。

## Conventional Commits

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

1. Scope 是修改所在的區域，如 `backend`、`web` 或 `openapi`。修改跨越多個區域，或只改根目錄的檔案時，省略 scope。
2. 描述用臺灣正體中文，不以句號結尾。
3. 破壞性修改在 type 或 scope 後加 `!`，並在 footer 寫 `BREAKING CHANGE:` 與說明。破壞性修改包括 API 的破壞性修改、移除或改名的設定 key，以及上一個發行版無法在其上執行的 migration。
4. 開發者不手動打 tag，也不手動修改版本號與 `CHANGELOG.md`。流程見[發版](../operations.md#發版)。
