# 設計文件與決定總表

`docs/architecture/` 讓開發者與 AI 在 GitHub 上讀到 selah 的系統設計：非功能需求、domain model、術語表、架構、資安與營運。決定總表列出每項技術決定的選擇、考慮過的選項、理由與 spike。

## Sub-features

- `index`：`docs/architecture/README.md` 的表格連到每份設計文件與它的每一節。
- `links`：每個相對連結都指向存在的檔案與 heading。
- `diagrams`：每張 Mermaid 圖在 GitHub 上畫成圖，不顯示原始碼。
- `decisions`：決定總表的每一列有選擇、考慮過的選項、理由與 spike 欄。
- `spikes`：決定總表連到的每個 spike 能從它的 tag 執行。

## How to get to it (user POV)

- 在 GitHub 開啟 `docs/architecture/README.md`，從表格點進其他文件。
- 在 GitHub 開啟 `docs/architecture/decisions.md`，從 Spike 欄點進 spike 的 tag。

## Driving it with verify-selah-docs

Preconditions:

- verify-selah-docs 的 Launch 步驟已完成：spike tag 已 fetch，render 工具已安裝。

情境：

- **索引連到每份文件**：執行 `python3 -I .claude/skills/verify-selah-docs/scripts/check-links.py .`。輸出沒有 broken 的連結，exit code 是 0。
- **圖表畫成圖**：以 `render.mjs` render `docs/architecture/README.md` 與 `docs/architecture/architecture.md`。輸出的 errors 是 0；截圖中每張圖都是方塊與箭頭，沒有 `flowchart` 等原始碼。
- **決定總表的欄位齊全**：以 `render.mjs` render `docs/architecture/decisions.md`。截圖中，開頭的 spike 列表之後的每張表都有「項目、選擇、考慮過的選項、理由、Spike」五欄。
- **術語表找得到概念**：執行 `` grep -n '^| 版本 | `Version`' docs/architecture/README.md ``。輸出一列，定義欄寫出作品的一個具體形式。
- **Spike 能執行**：依 `.claude/skills/verify-selah-docs/spikes.md` 執行 `chinese-search`。它的 `run.sh` 結束時印出的 p95 都低於 300 ms。

## Gotchas

- `gh` 沒有登入時，`render.mjs` 呼叫 GitHub 的 Markdown API 失敗，render 的情境失敗，原因與文件無關。
- 沒有 fetch spike tag 時，`check-links.py` 把 tag 連結報成 broken。
- `check-links.py` 只檢查 `docs/` 下的檔案與 spike tag，不檢查其他外部連結。外部連結失效時情境仍通過。
- Spike 的耗時隨機器負載變動。主機忙碌時 p95 可能超過門檻，原因與設計無關。
