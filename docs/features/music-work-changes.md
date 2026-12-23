# 建立與修改作品

管理者或編輯者在作品列表頁建立一件作品，再於[作品詳情](music-work-detail.md)修改它。Server 建立作品時同時建立它的第一個版本。兩個人同時修改同一件作品時，後送出的人收到錯誤，不會蓋掉前一個人的修改。

## Sub-features

- `music-work-changes.create`：作品列表頁的「新增作品」表單建立一件作品。頁面寫出「已新增「<標題>」。」，並把作品列在「在這個頁面新增的作品」。
- `music-work-changes.edit`：成員在作品詳情改標題並按「儲存」後，作品列表與「在這個頁面新增的作品」顯示新的標題。
- `music-work-changes.first-version`：`POST /api/v1/music-works` 回 `201`、`ETag` 與 `Location`，並建立作品的第一個版本。版本的編號是建立前最大的編號加 1。編號 2,147,483,647 已被使用時，版本的編號是較小的未使用編號。
- `music-work-changes.read`：`GET /api/v1/music-works/<id>` 回 `200`、`ETag` 與這件作品。沒有作品有這個 ID 時回 `404`。`Location` 指向這個網址。
- `music-work-changes.concurrency`：`PATCH /api/v1/music-works/<id>` 沒有 `If-Match` 時回 `428`；`If-Match` 不是目前的 revision 時回 `412`。Web client 收到 `412` 時請成員重新載入。重新載入後，作品詳情與「在這個頁面新增的作品」顯示其他人的修改，成員可以再修改並儲存。
- `music-work-changes.idempotency`：同一位成員在 24 小時內以同一個 `Idempotency-Key` 重送建立的請求時，server 回同一件作品，不建立第二件。
- `music-work-changes.validation`：Body 有契約沒有的欄位，或欄位的值不合法時回 `422`；body 不是 JSON 時回 `400`。兩者的 `content-type` 都是 `application/problem+json`。
- `music-work-changes.access`：瀏覽器從其他網站送出的修改請求回 `403`。`viewer` 建立或修改作品時回 `403`。
- `music-work-changes.audit`：建立與修改各在活動紀錄寫一筆，`target_id` 是作品的 ID。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並以管理者登入，使用列表上方的「新增作品」表單，再按作品的標題與「編輯」。API 的使用者對 `/api/v1/music-works` 發 `POST`，對 `/api/v1/music-works/<id>` 發 `GET` 或 `PATCH`。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- 資料庫有 `deploy/seed.sql` 的作品。
- Playwright 的 Chromium 已安裝。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。
- `$PG_BIN/psql` 可以以 `postgres` 連到 port `15432` 的資料庫。

以下的 `curl` 都帶 `-H "Cookie: $(cat "$STATE/cookie")"`，scenario 中省略不寫。Scenario：

- **在 web 表單建立與修改**：執行 `SELAH_URL=http://localhost:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm e2e`。`creates a music work and changes its details in the side panel` 通過：頁面寫出「已新增「E2E work <時間>」。」；在 side panel 改名、儲存並關閉後，「在這個頁面新增的作品」顯示 `E2E work <時間> renamed · 1 個版本`；`GET /api/v1/music-works` 的所有頁有新標題，沒有舊標題；axe 沒有回報違規。`reads back a created work that someone else changed first (#15)` 通過：以 API 改名後，在 side panel 儲存的修改顯示「這件作品已被修改」與「重新載入」；按「重新載入」後標題是 `E2E stale work <時間> theirs`；再修改、儲存並關閉後，列表顯示 `E2E stale work <時間> mine · 1 個版本`。
- **第一個版本的編號**：先執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --tuples-only --command "SELECT max(catalog_number) FROM version"`。再執行 `curl -sS -D - -H 'Content-Type: application/json' -d '{"title":"Scenario work"}' http://localhost:18080/api/v1/music-works`。回應是 `201`，有 `etag: "1"` 與 `location: /api/v1/music-works/<id>`，body 的 `version_count` 是 `1`。以 `--command "SELECT catalog_number FROM version WHERE music_work_id = '<id>'"` 查到的編號是先前的最大值加 1。執行 `curl -sS -D - http://localhost:18080<location>`，回應是 `200`、`etag: "1"` 與同一件作品。把 `<id>` 的最後一個字元換掉再送一次，回應是 `404`。
- **最大的編號已被使用**：以 `PATCH /api/v1/versions/<id>` 把一個版本的 `catalog_number` 改為 `2147483647`，回應是 `200`。再以上一個 scenario 的 `POST` 新增作品。回應是 `201`，以同一個查詢讀到的編號小於 `2147483647`，而且沒有其他版本使用它。執行後把該版本的編號改回原來的值。
- **同時編輯**：對上一個 scenario 的作品執行 `curl -sS -D - -X PATCH -H 'Content-Type: application/merge-patch+json' -d '{"title":"Renamed"}' http://localhost:18080/api/v1/music-works/<id>`，回應是 `428`。加上 `-H 'If-Match: "1"'` 再送一次，回應是 `200` 與 `etag: "2"`。以 `If-Match: "1"` 再送一次，回應是 `412`，body 的 `type` 是 `/problems/precondition-failed`。
- **重送建立的請求**：執行兩次 `curl -sS -H 'Content-Type: application/json' -H 'Idempotency-Key: scenario-key-<時間>' -d '{"title":"Idempotent work"}' http://localhost:18080/api/v1/music-works`。兩個回應的 `id` 相同。`SELECT count(*) FROM music_work WHERE title = 'Idempotent work'` 是 `1`。
- **契約外的欄位與無法解析的 JSON**：執行 `curl -sS -D - -H 'Content-Type: application/json' -d '{"title":"x","lyrics":"y"}' http://localhost:18080/api/v1/music-works`，回應是 `422`，body 的 `type` 是 `/problems/validation`。以 `-d '{"title":'` 再送一次，回應是 `400`，body 的 `type` 是 `/problems/bad-request`。兩個回應的 `content-type` 都是 `application/problem+json`。執行後 `SELECT count(*) FROM music_work WHERE title = 'x'` 是 `0`。
- **跨站的請求**：執行 `curl -sS -D - -H 'Sec-Fetch-Site: cross-site' -H 'Content-Type: application/json' -d '{"title":"Cross-site work"}' http://localhost:18080/api/v1/music-works`。回應是 `403`，body 的 `type` 是 `/problems/forbidden`。`SELECT count(*) FROM music_work WHERE title = 'Cross-site work'` 是 `0`。
- **viewer 不能建立作品**：執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "UPDATE member SET role = 'viewer' WHERE email = 'curl@selah.test'"`，再以 `curl` 建立一件作品。回應是 `403`，body 的 `type` 是 `/problems/forbidden`。執行後以 `role = 'administrator'` 改回來。
- **活動紀錄**：執行 `SELECT action, count(*) FROM audit_event WHERE target_id = '<id>' GROUP BY action ORDER BY action`，`<id>` 是「第一個版本的編號」建立的作品。結果是 `music_work.created` 1 筆，`music_work.updated` 的筆數等於「同時編輯」中回 `200` 的次數。

## Gotchas

- 新作品依建立的順序排在作品列表的最後一頁，所以 web 表單的 scenario 在「在這個頁面新增的作品」看新標題，再讀 API 的所有頁。只看第一頁的列表時，新標題不在那裡，看起來像失敗。
- 沒有 `$STATE/cookie`，或它的登入工作階段已結束時，`curl` 的 scenario 回 `401`，原因不在 feature。
- `curl` 不送 `Sec-Fetch-Site` 與 `Origin`，所以 server 不把它當成跨站的請求。跨站的 scenario 要自己加上 `Sec-Fetch-Site: cross-site`；漏加時回 `201`，看起來像 feature 壞了。
- `selah create-admin` 拒絕 `viewer` 的 email。viewer 的 scenario 沒有把角色改回 `administrator` 時，之後以同一個 email 執行 README 的建立指令會失敗。
- 同一個 `Idempotency-Key` 在 24 小時內一直有效。重跑重送的 scenario 時沒有換 key，第一個回應就是舊的作品，`count(*)` 仍是 `1`，但這次沒有驗證到建立。
- Transaction 中途失敗時什麼都不寫入，這點只能在 integration 測試中製造失敗來驗證，沒有 scenario。
