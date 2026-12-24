# 主題、經文出處與相關的作品

成員在[作品詳情](music-work-detail.md)看到作品的主題、經文出處與相關的作品。成員按一個主題，看到有這個主題的作品。管理者與編輯者加入與移除這三種內容。

## Sub-features

- `work-links.themes`：作品詳情列出作品的主題。管理者與編輯者按「編輯主題」後，選一個既有的主題，或輸入新的主題，再按「新增」。選單只列出名稱符合輸入文字的主題，並且不列出作品已有的主題。主題是 1 到 50 個字元。
- `work-links.theme-works`：成員按一個主題後，[搜尋](search.md)以這個主題為篩選條件，列出有這個主題的作品。網址是 `/search?theme=<主題>`。每件作品有「「<標題>」的樂譜」與「把「<標題>」存到裝置」按鈕。成員從結果開啟作品的 side panel，關閉它後，結果還在。
- `work-links.references`：作品詳情列出經文出處，例如「以弗所書 2:8–9」。書卷名稱以介面語系顯示。管理者與編輯者選書卷，輸入開始的章。書卷的選單只列出名稱符合輸入文字的書卷。節與結束的章可以不填。畫面不顯示經文內容。
- `work-links.reference-errors`：沒有選書卷、書卷沒有這一章、節超出 1 到 176，或結束在開始之前時，表單在欄位旁顯示錯誤，並把 focus 移到這個欄位。API 對同樣的值回 `422`。
- `work-links.related`：管理者與編輯者按「從曲庫選擇作品」，搜尋作品後選擇它。兩件作品的詳情都列出對方。選單不列出作品自己。API 對作品自己的 ID 回 `422`。
- `work-links.remove`：編輯時，每個項目旁有「移除」按鈕。移除後，focus 移到這個區塊。
- `work-links.search`：搜尋主題的名稱時，結果列出這個主題與有這個主題的作品。搜尋書卷的中文名稱或英文名稱時，結果列出引用這卷書的作品。移除後，搜尋不再以它找到作品。
- `work-links.states`：三個區塊各自顯示載入中、錯誤與空狀態。錯誤有「再試一次」按鈕。修改失敗時，區塊寫出原因。作品只存在裝置上時，畫面寫出三個區塊需要連線。Server 比 App 舊而沒有這三種內容時，畫面不顯示三個區塊。
- `work-links.access`：`contributor` 與 `viewer` 看不到編輯的按鈕。API 對他們的修改回 `403`。每次修改在活動紀錄有一筆紀錄。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並登入，按「所有作品」，再按一件作品的標題。三個區塊在版本之後。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- 資料庫有 `deploy/seed.sql` 的作品。
- Playwright 的 Chromium 已安裝。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。

以下的 `curl` 都帶 `-H "Cookie: $(cat "$STATE/cookie")"`，scenario 中省略不寫。`<id>` 是 `GET /api/v1/music-works?limit=1` 的作品的 ID。Scenario：

- **成員的流程**：執行 `SELAH_URL=http://localhost:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="<psql 指令>" pnpm --filter web exec playwright test --project=member work-links.spec.ts`。每個測試都通過：
  - 作品加上一個既有的主題與一個新的主題。按主題與搜尋主題都找到這件作品。按主題後，把這件作品存到裝置，畫面寫出「已把「<標題>」存到裝置。」。移除主題後，搜尋找不到它。
  - 結束在開始之前的經文出處在欄位旁顯示錯誤。修正後，詳情以中文與英文顯示書卷名稱，搜尋「俄巴底亞書」找到這件作品。
  - 兩件相關的作品互相列出對方。從其中一件移除後，兩件都不再列出對方。
  - `contributor` 與 `viewer` 看得到主題，看不到編輯的按鈕，`POST` 回 `403`。
  - 三個區塊顯示載入中、錯誤與空狀態。
  - 畫面在 640、768 與 1,200 px 寬沒有水平溢出。截圖在 `frontend/apps/web/test-results/`。
- **重送相同的主題**：對 `http://localhost:18080/api/v1/music-works/<id>/themes` 送出兩次 `POST`，body 是 `{"name":"恩典"}`。兩個回應的 `id` 相同，`GET` 同一個網址只列出一個「恩典」。
- **活動紀錄**：以瀏覽器或 `curl` 加入與移除主題、經文出處與相關的作品各一次。以 `$PG_BIN/psql` 讀活動紀錄最新的六筆，每次操作各有一筆。

## Gotchas

- 選擇相關的作品時，選單只列出搜尋結果的第一頁。找不到作品時，輸入更完整的標題。
