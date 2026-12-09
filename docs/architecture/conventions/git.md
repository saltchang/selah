# Git 與 PR

selah 用 trunk-based development，每個 issue 一個短期 branch 與一個 PR。Commit message 與 PR title 遵守 [Conventional Commits 1.0](https://www.conventionalcommits.org/en/v1.0.0/)。格式、type 與 scope 由 commitlint [檢查](../decisions.md#工具檢查的規範)。

1. Issue 太大時，拆成每個都能獨立合併的 issue。
2. Type 依修改的效果選擇，因為 release-please 依 type 決定下一個版本號。`feat` 只用在成員或維運者看得到的新功能。
3. 修改跨越多個區域，或只改根目錄的檔案時，省略 scope。
4. 描述用臺灣正體中文。
5. 下列修改是破壞性修改：API 的破壞性修改、移除或改名的設定 key，以及上一個發行版無法在其上執行的 migration。
6. 開發者不手動打 tag，也不手動修改版本號與 `CHANGELOG.md`。流程見[發版](../operations.md#發版)。
