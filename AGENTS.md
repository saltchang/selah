## s10x

This repo uses s10x. Each issue moves through build and ship. The design stage before build is optional and runs with `/s10x:design <issue number>`. The AI stops only at cards that need a person. Run an issue with `/s10x:next <issue number>`. Before you write docs, commit messages or code comments, or post text to an issue or PR, run the `s10x:writing` skill and follow it. Add instructions for one stage under a `## s10x: <stage>` heading, such as `## s10x: build`. `s10x init` leaves those sections alone. A standing rule for the sessions that work on issues is one file in `.s10x/rules/` of the repo's main working tree. Only the requester, or a session that manages several issues for the requester, adds one. Such a session deletes only the files it added.

## 開發規範

開發規範只寫工具無法檢查的規範；format、lint、coverage 門檻與 commit 格式[由工具檢查](docs/architecture/decisions.md#工具檢查的規範)，git hook 或 CI 失敗時依工具的訊息修正。做一項任務之前，只讀該任務的文件：

- 寫程式或測試：讀[程式設計與測試](docs/architecture/conventions/code.md)。開發採 TDD，並維護 unit、integration、E2E 與 regression 測試。程式結合 OOP 與 functional programming 的優點，減少 side effect，遵守 Clean Code；非必要盡量不寫巢狀的 `if` 與迴圈；非必要不寫 comment。
- 寫文件：讀[文件](docs/architecture/conventions/docs.md)。文件遵守 Controlled Language 原則與 selah 的補充規則。
- Commit 或開 PR：讀[Git 與 PR](docs/architecture/conventions/git.md)。依修改的效果選 Conventional Commits 的 type，不手動打 tag 或修改版本號。
- Review PR：讀[review 檢查清單](docs/architecture/conventions/review.md)。每個 PR 經過 code review，特定類型的 PR 另經資安 review。

## 設計系統

AI 不啟動 Storybook 的 dev server（`storybook dev`）。在 `frontend/apps/storybook` 執行下列指令，每個指令結束時不留下 process：

- 列出元件、它們的 story 與 props：`pnpm components`。它先執行 `storybook build`。
- 執行受影響的 story：`pnpm stories`。它只執行與未 commit 的修改有關的 story 檔；修改 design token、`@selah/styles` 的 CSS、Storybook 的設定或 `pnpm-lock.yaml` 時，它執行全部的 story。`pnpm stories:all` 執行全部的 story。
- 取得一個 story 的截圖：`pnpm screenshot <story id> [輸出的檔案]`。它讀 `storybook-static`，所以先執行 `pnpm build` 或 `pnpm components`。Story ID 見 `pnpm components` 的輸出。

CI 的 [`ui-check`](docs/architecture/conventions/git.md#ci-的檢查) 比對 PR head 與 merge-base 的 story 截圖。Git 不保存任何截圖，AI 也不提交本機的截圖。修改 story 的外觀時，依下列步驟確認：

1. PR 打算改變 story 的外觀時，以 `gh pr edit <PR 號碼> --add-label ui-change` 加上 label `ui-change`。PR 沒有這個 label，而 story 的外觀改變時，`ui-check` 失敗。
2. `ui-check` 結束後，PR body 的「外觀改變」區塊列出外觀改變、新增與刪除的 story ID。
3. 以 `gh run download <run id> --name ui-diff` 下載修改前、修改後與差異的圖，確認差異只來自這次的修改。

## s10x: design

- 每張設計卡片附上 prototype 的連結。依下列步驟分享 prototype，連結是最後一個指令輸出的 `url`：
  1. 執行 `s10x protozero build`。它印出匯出的資料夾。
  2. 執行 `python3 -m zipfile -c <zip 檔> <匯出的資料夾>`，因為 `dropgo` 直接上傳資料夾時會漏掉子資料夾的檔案。
  3. 執行 `dropgo upload <zip 檔> --path selah-design-<issue 編號> --visibility owner --expires 30d --replace`。

## s10x: build

- Issue 新增或改變畫面時，在寫頁面的程式之前，先寫該畫面使用假資料的 story，並在 [Board](docs/architecture/design-system.md#六種畫面) 的六種畫面確認它。Story 放在 `frontend/apps/storybook/src/pages/`。
- 修改 UI、CSS 或 client 端的 JavaScript 之前，執行 `modern-web-guidance` skill，並依[設計系統](docs/architecture/design-system.md)使用元件與 design token。分工見[決定總表](docs/architecture/decisions.md#前端)的「modern-web-guidance 與 React Aria Components 的分工」。
- Gate 卡片列出 PR head 的每個 required check 各自的結果：通過、失敗或 skipped。規則見 [CI 的檢查](docs/architecture/conventions/git.md#ci-的檢查)。
- Gate 卡片附上 PR 的 Storybook artifact 的連結。連結在 `ui-check` 的 job summary。`ui-check` 是 skipped 時，寫明這個 PR 沒有 Storybook artifact。
- Story 修改前後的截圖以 CI 的 `ui-diff` artifact 為準。PR 只附上 artifact 的連結與重點截圖，不把 `ui-diff` 的截圖複製到 `.s10x/evidence/`。
