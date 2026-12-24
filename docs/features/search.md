# 搜尋

成員在[首頁](home.md)或搜尋頁的上方輸入標題、副標題、編號、人物的名稱、主題、書卷或[歌詞](lyrics.md)，看到符合的主題、人物與作品。每件作品之下有它的版本，依語言分組。符合的文字有標示。成員輸入時就看到建議，不必送出搜尋。成員以篩選條件縮小結果，也可以只用篩選條件列出版本。

## Sub-features

- `search.text`：成員輸入標題或副標題中的文字。中文從任何一個字開始比對。英文單字從單字的開頭比對，不分大小寫，例如「gra」找得到「Grace」，「race」找不到它。
- `search.lyrics`：成員輸入歌詞中的文字。符合的版本下方有歌詞的片段，片段的 `lang` 是版本的語言。一句話跨越兩行時，成員在換行處輸入空格就能找到它。歌詞與搜尋字串中連續的空格視為一個空格，全形空格也是空格。只有歌詞符合的作品排在其他符合的作品之後。
- `search.number`：成員輸入編號。編號完全相同的版本排在最前面，其次是標題或副標題符合的作品，其中標題完全相同的作品在前，再來是編號以這些數字開頭的版本。
- `search.links`：成員輸入主題或書卷的名稱。規則見[主題、經文出處與相關的作品](work-links.md)。
- `search.people`：成員輸入[人物](people.md)的名稱。畫面依序列出標題、副標題或編號符合的作品、符合的人物與他署名的作品。只有主題或書卷符合的作品排在他們之後。人物最多 20 位。標題、副標題或編號符合的作品超過第一頁時，人物排在第一頁的作品之後。人物的名稱開啟人物頁的 side panel。
- `search.results`：標題開啟[作品詳情](music-work-detail.md)的 side panel，編號開啟[版本詳情](version-detail.md)的 side panel。關閉 side panel 後，搜尋結果還在。
- `search.next-page`：一頁最多 50 件作品。成員捲到接近底部時，client 載入下一頁。
- `search.url`：網址 `/search?q=<文字>` 保留搜尋字串。在新分頁開啟同一個網址時，畫面顯示同一個搜尋字串與結果。
- `search.filters`：搜尋結果的上方有調、BPM、拍號、語言、主題與譜種的 chip。選項只有曲庫中使用過的值。沒有選項的篩選條件沒有 chip。成員改變條件時，結果立刻更新。同一種條件的多個值，符合其中一個就算符合。不同種的條件要全部符合。以主題篩選時，每件作品有打開樂譜與存到裝置的按鈕。
- `search.filters-alone`：成員不輸入文字就按「搜尋」時，畫面開啟 `/search`。成員只選篩選條件，就看到符合的版本與它們的作品。
- `search.type`：有搜尋字串時，成員以 chip 只看作品、人物、主題或歌詞片段。有篩選條件時，結果不含人物與主題。
- `search.filter-panel`：篩選條件的內容在 1,200 px 以上是 chip 旁的浮層，在 768 px 到 1,199 px 是 dialog，在 767 px 以下是底部的 sheet。
- `search.filter-url`：網址保留類型與篩選條件，例如 `/search?q=恩典&type=work&key=Eb&key=D&bpm=60-90&lang=nan`。按上一頁回到前一組條件。輸入新的文字時，類型與篩選條件不變。
- `search.clear`：「清除」清除一種條件，「清除全部」清除所有篩選條件。沒有結果時，「清除全部條件」清除類型與篩選條件，並保留搜尋字串。
- `search.filter-states`：選項載入中、載入失敗與曲庫沒有選項時，篩選列各顯示它的狀態。失敗時有「再試一次」按鈕。Server 比 App 舊而沒有篩選條件時，畫面不顯示篩選列。
- `search.fresh`：建立或修改作品與版本後，下一次搜尋讀到新的內容。
- `search.states`：畫面顯示「搜尋中…」、「找不到「<文字>」」，或失敗的原因與「再試一次」按鈕。斷網時，搜尋欄位與按鈕停用，欄位下方寫出「搜尋需要連線。」。
- `search.suggestions`：成員在搜尋欄輸入文字時，畫面依作品、人物、主題與歌詞列出建議，每類最多 3 筆，符合的文字有標示。作品的建議是標題、副標題或編號符合的作品。按一個作品、人物或歌詞的建議時，client 開啟作品、人物或版本的 side panel。按一個主題的建議時，client 列出有這個主題的作品。畫面寬 1,200 px 以上時，建議在搜尋欄下方。畫面較窄時，成員按搜尋欄後，搜尋欄與建議佔滿畫面。
- `search.suggestions-keyboard`：`⌘K` 或 `Ctrl+K` 把 focus 移到搜尋欄。上下方向鍵在建議之間移動，Enter 開啟建議，Esc 關閉建議並保留文字。成員沒有移到任何建議時，Enter 送出搜尋。
- `search.suggestions-request`：成員停止輸入 150 ms 後，client 才要求建議，所以快速輸入時只要求最後一個搜尋字串的建議。較早的回應不覆蓋它。輸入法組字完成前，client 不送出請求。
- `search.suggestions-states`：建議的位置顯示「搜尋中…」、「沒有「<文字>」的建議」，或失敗的原因與「再試一次」按鈕。建議出現時，螢幕報讀讀出「<數量> 筆建議」。
- `search.api`：`GET /api/v1/search?q=<文字>` 回傳一頁結果與 `next_cursor`。第一頁的 `themes` 是符合的主題，`people` 是符合的人物。`%`、`_`、引號與反斜線沒有特殊意義。參數 `type`、`key`、`min_bpm`、`max_bpm`、`time_signature`、`language`、`theme` 與 `score_type` 縮小結果。文字與篩選條件都沒有、文字超過 200 個字元，或其中一個值不合法時，API 回 `422`。`GET /api/v1/search/filters` 回傳篩選條件的選項。
- `search.suggestions-api`：`GET /api/v1/search/suggestions?q=<文字>` 回傳 `music_works`、`people`、`themes` 與 `lyrics`，每個最多 3 筆，順序與搜尋結果相同。`q` 是必填。它的規則與 `search.api` 相同。篩選條件不影響建議。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並登入，在「搜尋曲庫」輸入文字，再按一個建議，或按「搜尋」或 Enter。畫面窄於 1,200 px 時，先按「搜尋曲庫」開啟全螢幕的搜尋。也可以直接開啟 `http://localhost:18080/search?q=<文字>`。不輸入文字就按「搜尋」時，畫面開啟 `/search`，成員在這裡只選篩選條件。

## Driving it with verify-selah

Preconditions:

- 資料庫有 `deploy/seed.sql` 的 5,000 筆作品。每筆的副標題是「示範詩歌第 N 首」，編號 `1` 到 `20000` 各有一個版本。
- `frontend/apps/web/dist/` 是這個 commit 建置的 web client。
- Playwright 的 Chromium 已安裝。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。

Scenario：

- **成員搜尋的流程**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm e2e e2e/search.spec.ts`。每個測試都通過：
  - 搜尋「異恩」列出標題含「奇異恩典」的作品，「異恩」有標示。新分頁開啟同一個網址時，結果相同。
  - 搜尋 `12` 時，第一件作品有編號 `12` 的版本。
  - 以大寫搜尋英文標題中的一個單字，列出這件作品。
  - 修改標題後，舊標題找不到作品，新標題找得到它。
  - 捲到底時，結果超過 50 件。
  - 斷網時，搜尋欄位停用。
  - 只選一個調與一個語言時，結果有同時符合兩者的版本。新分頁開啟同一個網址時，條件與結果相同。按上一頁回到只有調的條件。
  - 以鍵盤移動 BPM 的滑桿時，網址的範圍跟著改變。類型選「人物」時，結果沒有作品。
  - 沒有結果時，「清除全部條件」只留下搜尋字串。
  - 篩選列顯示載入中、錯誤與空狀態。
  - 畫面在 640、768 與 1,200 px 寬沒有水平溢出。
- **輸入時的建議**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm e2e e2e/search-suggestions.spec.ts`。每個測試都通過：
  - 輸入兩個字後，作品、人物、主題與歌詞各有一筆建議，兩個字有標示。按每一筆建議都開啟它的網址。
  - `⌘K` 與 `Ctrl+K` 把 focus 移到搜尋欄。方向鍵、Enter 與 Esc 依 `search.suggestions-keyboard` 操作建議。
  - 較早的搜尋字串的回應較晚到達時，建議不變。
  - 以注音組字時，client 沒有送出請求。組字完成後，client 只以完成的文字送出一個請求。
  - API 延遲、失敗與沒有資料時，畫面顯示各自的狀態。
  - 在 768 px 寬斷網時，「搜尋曲庫」停用，畫面寫出「搜尋需要連線。」。
  - 在 640、768 與 1,199 px 寬，搜尋欄與建議佔滿畫面。在 1,200 px 寬，建議在搜尋欄下方。截圖在 `frontend/apps/web/test-results/`。
- **建議的 API**：執行 `curl -sS -G -H "Cookie: $(cat "$STATE/cookie")" --data-urlencode 'q=唱' http://localhost:18080/api/v1/search/suggestions`。`lyrics` 有 3 筆，每筆的 `lyrics_excerpt` 含「唱」。
- **以人物的名稱搜尋**：執行 `curl -sS -G -H "Cookie: $(cat "$STATE/cookie")" --data-urlencode 'q=示範作者12' http://localhost:18080/api/v1/search`。`people` 的每個 `name` 含「示範作者12」，`items` 有這些人物署名的作品。`people.spec.ts` 檢查畫面的順序，見 [people.md](people.md)。
- **不合法的篩選條件**：執行 `curl -sS -o /dev/null -w '%{http_code}\n' -H "Cookie: $(cat "$STATE/cookie")" 'http://localhost:18080/api/v1/search?min_bpm=-1'`。回應是 `422`。把參數改成 `key=H`、`time_signature=3/5` 或 `min_bpm=90&max_bpm=60` 時，回應也是 `422`。
- **特殊字元與長度上限**：執行 `curl -sS -w '\n%{http_code}\n' -G -H "Cookie: $(cat "$STATE/cookie")" --data-urlencode 'q=%' http://localhost:18080/api/v1/search`。回應是 `200`，`items` 只有原文含 `%` 的作品。把 `q` 改成 201 個 `a` 時，回應是 `422`，`content-type` 是 `application/problem+json`。
- **升級既有的資料庫**：以 `$PG_BIN` 的工具建立一個資料庫，套用 `0013` 之前的 migration 並寫入作品，再執行 `selah migrate`。每件作品與每個版本在 `search_document` 各有一列。再以 `psql` 修改一件作品的標題，它的列有新的標題。`cargo test -p infrastructure search` 有同一個檢查。

## Gotchas

- Playwright 沒有設定 `reducedMotion: "reduce"` 時，side panel 的進場動畫中發生的捲動會關閉它。
