# Git 與 PR

selah 用 trunk-based development，每個 issue 一個短期 branch 與一個 PR。Commit message 與 PR title 遵守 [Conventional Commits 1.0](https://www.conventionalcommits.org/en/v1.0.0/)。格式、type 與 scope 由 commitlint [檢查](../decisions.md#工具檢查的規範)。

1. Issue 太大時，拆成每個都能獨立合併的 issue。
2. Type 依修改的效果選擇，因為 release-please 依 type 決定下一個版本號。`feat` 只用在成員或維運者看得到的新功能。
3. 修改跨越多個區域，或只改根目錄的檔案時，省略 scope。
4. 描述用臺灣正體中文。
5. 下列修改是破壞性修改：API 的破壞性修改、移除或改名的設定 key，以及上一個發行版無法在其上執行的 migration。
6. 開發者不手動打 tag，也不手動修改版本號與 `CHANGELOG.md`。流程見[發版](../operations.md#發版)。

## CI 的檢查

CI 檢查 PR 的 job 以 `-check` 結尾，與它檢查的程式碼、image 或 App 區分。PR 合併前要通過六個 required check：`quick-check`、`backend-check`、`frontend-check`、`ui-check`、`image-check` 與 `security-check`。一個 job 只在它的輸入與同一個 PR 上一次成功時不同才執行，否則以 `if:` 跳過並回報結果。輸入是 job 讀取的檔案；修改 CI 的 workflow 或判斷 script 時，每個 job 都執行。來自 fork 的 PR 不沿用之前的 commit 的結果，每個 job 依 PR 的全部修改判斷是否執行，因為列為輸入的檔案能執行沒有列為輸入的檔案。PR 的 branch 必須與 `main` 同步，所以合併後的 `main` 與 PR 最後一次通過檢查的內容相同。

| Check | 執行的時機 | 內容 |
| --- | --- | --- |
| `quick-check` | PR 的每次 push、開啟、重新開啟、轉成 ready，PR 的 title 或描述修改時，以及 PR 的 label 修改時 | Commit message 與 PR title 的檢查；secret 掃描與 Prettier，在同一個 commit 已通過時不重跑；判斷其他 job 是否執行 |
| `backend-check` | 後端、`openapi/`，或 `.github/ci/changes.sh` 沒有列在任何清單的檔案有變更 | Rust 的 format、lint、分層、測試與 coverage |
| `frontend-check` | 前端、`openapi/`，或 `.github/ci/changes.sh` 沒有列在任何清單的檔案有變更 | 前端的 lint、分層、型別、測試、翻譯與 API 契約 |
| `ui-check` | PR 有 label `ui-change` 時與 `frontend-check` 相同。PR 沒有這個 label 時，依 PR 的全部修改判斷，因為先前通過的 `ui-check` 可能在 PR 有這個 label 時執行。Job `ui-compare` 與 `frontend-check` 同時開始，`ui-check` 在 `ui-compare` 結束後開始。Draft PR 也執行這兩個 job | 在同一個 image 的 Playwright container 建置 PR head 與 merge-base（PR head 與 `main` 的 merge-base）的 Storybook，對 PR 影響的 story 截圖，再逐像素比對兩邊的截圖。Job `ui-compare` 把 story 分成三份，同時截圖並比對，所以比對全部的 story 時，每個 job 在 10 分鐘的上限內結束。`ui-check` 合併三份的結果。`ui-compare` 不是 required check，因為缺少任何一份的結果時 `ui-check` 失敗。Vitest 的 module graph 決定 PR 影響哪些 story，與 `pnpm stories` 相同；PR 修改 design token、`@selah/styles` 的 CSS、Storybook 的設定或 `pnpm-lock.yaml` 時，它比對每個 story。它也比對[不使用 React 的 HTML 頁面](../design-system.md)與 story 的 Button。PR 沒有 label `ui-change`，而 story 的外觀改變時，story 無法截圖時，或 HTML 頁面的 Button 與 story 不同時，它失敗。新增與刪除的 story 不使它失敗。它把外觀改變、新增與刪除的 story ID 寫進 job summary，並上傳 artifact `ui-diff`（修改前、修改後與差異的圖）、`ui-result` 與 `storybook`（PR head 的 Storybook，它的 Board 可以切換外觀改變的畫面修改前與修改後的圖）。它也測試 Board，並依[六種畫面](../design-system.md#六種畫面)的規則對頁面的 story 截圖與檢查寬度。Merge-base 的截圖存在 Actions cache，cache key 包含 merge-base 的 SHA、Playwright container 的 digest、比對 script 的 hash 與 story 所屬的份 |
| `image-check` | PR 不是 draft，而且有變更的檔案不全是 `docs/` 的檔案或只有 `quick-check` 與 `security-check` 讀取的檔案。只有 `quick-check` 與 `security-check` 讀取的檔案是 Markdown、`.github/` 與 `.claude/` 的檔案，以及 repo 根目錄中 Git、Prettier、s10x、lefthook、commitlint、release-please 與 cargo-deny 的設定檔。`docs/` 以外的其他檔案，包括沒有列在任何清單的檔案，都是 `image-check` 的輸入 | Image build、Storybook 的 image 的 build 與執行、以瀏覽器開啟這個 image 的 Board、E2E、Lighthouse CI、參考部署的檢查，以及從 stable 版升級、備份與還原的演練；lockfile 或 `deploy/Dockerfile` 有變更時另外掃描 image 的弱點；App 的輸入（見 `android-check`）有變更時，等 `app-check` 結束後下載 App 與 tauri-driver，以 tauri-driver 執行登入的 E2E |
| `app-check` | 與 `image-check` 在 App 的步驟的時機相同：PR 不是 draft，而且 App 的輸入（見 `android-check`）有變更。它與 `image-check` 同時開始 | 建置 Linux 桌面版的 debug App，執行它的 Rust lint、format 檢查與測試，上傳 deb 的 artifact `selah-app-linux`，以及給 `image-check` 的 App 與 tauri-driver。它不是 required check，因為它失敗時 `image-check` 也失敗 |
| `android-check` | PR 不是 draft，而且 App 的輸入有變更。App 的輸入是 Tauri App、web client 的程式碼、`frontend/packages/` 與 `openapi/` | 建置 Android 的 debug APK，在模擬器安裝並確認 App 顯示第一個畫面。它不是 required check |
| `security-check` | PR 不是 draft，而且 Markdown 以外的檔案有變更 | SAST；lockfile 有變更時另外執行依賴的政策檢查與弱點掃描；`.github/` 有變更時另外執行 workflow 稽核與 Scorecard |

規則：

1. `main` 的 run 只建置並發布 image 與 [Storybook 的 image](../operations.md#storybook-的-image)、更新 release PR 與發版（[發版](../operations.md#發版)），不重跑測試與掃描。
2. Release PR 的 CI run 等維護者在發版時核准後才執行（[發版](../operations.md#發版)）。
3. 每週的排程執行依賴的弱點掃描、`main` 的 image 弱點掃描、Scorecard、整個歷史的 secret 掃描與 mutation testing。k6 每天排程。PR 修改 k6 的輸入時，`perf-check` 執行 k6，它與其他 job 一樣，在輸入與上一次成功時不同才執行。
4. 快取只由 `main` 的 run 寫入，PR 的 run 只讀取，因為 PR 寫入的快取只有該 PR 讀得到。例外是 merge-base 的截圖：PR 的 job `ui-compare` 寫入它，同一個 PR 之後的 run 的 `ui-compare` 讀取它。

   | 快取 | 存放的位置 | `main` 的 run 寫入的時機 |
   | --- | --- | --- |
   | Image layer | GHCR 的 `buildcache-amd64` 與 `buildcache-arm64` tag，每次寫入把 tag 移到新的快取 | 每次 |
   | 後端的 Rust | Actions 快取 | 合併的 commit 修改了 `Cargo.lock` 或 `rust-toolchain.toml`，以及每週的排程 |
   | pnpm | Actions 快取 | 合併的 commit 修改了 `pnpm-lock.yaml`，以及每週的排程 |
   | App 的 Rust 與 tauri-driver | Actions 快取 | 合併的 commit 修改了 App 的 `Cargo.lock` 或 `rust-toolchain.toml`，以及每週的排程 |
   | Android 的 system image | Actions 快取 | 每次的 run 與每週的排程發現快取不存在時 |

   每次 `main` 的 run 與每週的排程寫入快取之後，`prune-caches` 刪除後端的 Rust、App 的 Rust 與 pnpm 各自較舊的 Actions 快取，只留最新的一份，讓總量低於 GitHub 給一個 repo 的 10 GB。

5. 開發者在 review 之前把 PR 轉成 ready，`image-check` 與 `security-check` 才會執行。
6. CI 結束後，workflow `UI report` 以 `workflow_run` 觸發，從 `main` 執行，不執行 PR 的程式碼。它讀取這次 run 的 artifact `ui-result`；這次 run 沒有 `ui-result` 時，它讀取同一個 head 最新的 `ui-result`。它只接受其中的 story ID 與 commit SHA，再把「外觀改變」區塊寫進 PR body。這個區塊在 `<!-- ui-changes -->` 與 `<!-- /ui-changes -->` 之間，放在交付報告之後。PR 的 head 已經比這次 run 新時，它不修改 PR body。
