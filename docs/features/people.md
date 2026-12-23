# 人物與署名

成員在[作品詳情](music-work-detail.md)與[版本詳情](version-detail.md)看到署名，並開啟人物頁，看該人物署名的作品與版本。管理者與編輯者加入與移除署名，並修改人物的名稱。

## Sub-features

- `people.credits`：作品詳情與版本詳情的「署名」區塊依署名角色列出人物。每位人物的名稱連到 `/people/<id>`。沒有署名時，畫面寫出「還沒有署名。」。
- `people.add`：管理者與編輯者按「編輯署名」後，選擇署名角色，輸入人物的名稱，從清單選擇人物，再按「加入」。畫面寫出「已加入作詞：<名稱>。」。清單先列出名稱含有這些文字的既有人物。
- `people.create`：沒有人物的名稱與輸入的文字相同時，清單的最後一項是「建立「<名稱>」」。選擇它並按「加入」後，server 建立人物並加入署名。
- `people.same-name`：兩位人物可以有相同的名稱。Client 以成員最後選擇的人物加入署名。
- `people.duplicate`：編輯者在同一件作品以同一個署名角色加入同一位人物兩次時，server 只保存一筆署名。
- `people.remove`：編輯者按「移除作詞：<名稱>」後，畫面不再顯示這筆署名。人物頁仍能開啟。
- `people.page`：人物頁顯示人物的名稱，並依署名角色分組列出作品與版本。每一組的作品連到作品詳情，版本連到版本詳情。
- `people.rename`：管理者與編輯者在人物頁按「編輯」，修改名稱並按「儲存」。作品詳情、版本詳情與[搜尋](search.md)結果都顯示新的名稱。
- `people.states`：人物頁與「署名」區塊各有載入中、錯誤與沒有資料的畫面。錯誤的畫面有「再試一次」按鈕。
- `people.offline`：成員在斷網時開啟已存到裝置的作品，「署名」區塊寫出「署名需要連線。」。斷網時，「編輯署名」停用。編輯者在編輯署名時斷網，人物的清單關閉，人物欄位、「加入」與「移除」停用。恢復連線後，它們恢復可用。
- `people.access`：`contributor` 與 `viewer` 看不到「編輯署名」與人物頁的「編輯」。API 對他們的修改回 `403`。
- `people.audit`：建立人物、修改人物、加入署名與移除署名，各在活動紀錄寫一筆。動作是 `person.created`、`person.updated`、`credit.added` 與 `credit.removed`。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並登入，按一件作品的標題，再看「署名」區塊。按人物的名稱開啟人物頁，或直接開啟 `http://localhost:18080/people/<id>`。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- 資料庫有 `deploy/seed.sql` 的作品與人物。
- Playwright 的 Chromium 已安裝。
- `SELAH_PSQL` 是以 superuser 連到 Launch 的 PostgreSQL 的 `psql` 指令，見 [offline.md](offline.md#driving-it-with-verify-selah)。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。
- `$PG_BIN/psql` 可以以 `postgres` 連到 port `15432` 的資料庫。

以下的 `curl` 都帶 `-H "Cookie: $(cat "$STATE/cookie")"`，scenario 中省略不寫。Scenario：

- **加入、改名與移除**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="<psql 指令>" pnpm e2e e2e/people.spec.ts`。`credits a new and an existing person, renames the person everywhere, and removes a credit` 通過：同一位人物以「作詞」加入兩次後，作品詳情只有一筆；人物頁在「作詞」列出作品，在「翻譯」列出版本；改名後，作品詳情、版本詳情與搜尋結果顯示新的名稱，搜尋舊的名稱找不到結果；移除署名後，作品詳情寫出「還沒有署名。」，人物頁仍能開啟；axe 沒有回報違規。
- **搜尋結果中人物的位置**：同一個指令的 `lists a person found by name after a work with the name in its title, and before a work credited to the person` 通過：搜尋結果依序列出標題含有名稱的作品、人物與他署名的作品。
- **三種寬度的外觀**：同一個指令的 `shows the person page and the credit editor without horizontal overflow` 通過：人物頁與署名編輯在 640、768 與 1,200 px 寬沒有水平溢出。截圖在 `frontend/apps/web/test-results/`，檔名是 `person-<寬度>.png` 與 `credits-<寬度>.png`。
- **載入中、錯誤與沒有資料**：同一個指令的 `shows that it loads the credited works, why it could not, and that there are none` 通過：人物頁先寫出「載入署名的作品…」；API 回 `500` 後，畫面有「再試一次」；重試成功後，畫面寫出「還沒有署名的作品。」。
- **權限角色**：同一個指令的 `shows no edit to a contributor and a viewer, and refuses their changes` 通過：兩種權限角色都看得到署名，沒有編輯的按鈕，4 種修改的請求都回 `403`。
- **活動紀錄**：執行 `curl -sS -H 'Content-Type: application/json' -d '{"name":"Scenario person"}' http://localhost:18080/api/v1/people`，記下 `id`。以 `GET /api/v1/music-works?limit=1` 取得作品的 ID。對 `http://localhost:18080/api/v1/music-works/<作品的 ID>/credits/lyricist/<id>` 依序送出 `PUT`、`PUT` 與 `DELETE`，每個回應都是 `204`。再執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "SELECT action, detail FROM audit_event ORDER BY occurred_at DESC LIMIT 3"`。結果有 `person.created`、`credit.added` 與 `credit.removed` 各一筆。兩筆署名的 `detail` 有 `role` 與 `person_id`。

## Gotchas

- 重新載入 side panel 中的人物頁時，瀏覽器保留 history state，所以畫面仍是 side panel。
- 人物不能刪除，所以重跑 scenario 時，同名的人物會累積。E2E 的名稱帶有時間，手動的 scenario 以 `id` 分辨人物。
- 搜尋只在第一頁列出人物，最多 20 位。名稱太常見時，新的人物可能不在其中，看起來像失敗。
