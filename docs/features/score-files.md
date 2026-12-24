# 樂譜檔

管理者或編輯者為一個版本上傳 PDF、MusicXML 或 MIDI 的樂譜檔，成員在[樂譜頁](score-page.md)閱讀或下載它。Server 以內容的 SHA-256 為 key 把檔案存在檔案系統，下載時檢查登入工作階段。維運者以 `selah check-storage` 檢查儲存中的檔案。

## Sub-features

- `score-files.upload`：作品列表的每件作品有「「<標題>」的樂譜」按鈕。按下後，每個版本有「上傳樂譜檔」表單；成員選擇譜種與檔案並按「上傳」後，頁面寫出「已上傳<譜種>。」。
- `score-files.reader`：版本的每種譜種有「打開樂譜：<譜種>」連結。連結開啟樂譜頁，樂譜閱讀器以 PDF.js 顯示 PDF 樂譜檔，含 JBIG2 與 JPEG 2000 影像，瀏覽器沒有 CSP 違規的訊息。
- `score-files.validation`：`PUT /api/v1/versions/<id>/score-files/<譜種>` 依 body 的內容判斷樂譜格式，不看副檔名與 `Content-Type`。內容不是 PDF、MusicXML（`.musicxml` 或 `.mxl`）或 MIDI 時，包括 JAR、EPUB 與其他 ZIP 檔，回 `422`，code 是 `unsupported_format`；超過 50 MB 時回 `413`。Web client 對兩者寫出「請選擇不超過 50 MB 的 PDF、MusicXML 或 MIDI 檔。」。
- `score-files.download`：`GET /api/v1/score-files/<id>/content` 回 `200`、`Cache-Control: private, no-cache`、以 SHA-256 為值的 `ETag` 與 `Content-Disposition: attachment`，所以瀏覽器不在頁面中開啟檔案。帶一個 `Range` 時回 `206` 與要求的 bytes。沒有登入工作階段時回 `401`。
- `score-files.access`：`viewer` 能下載與閱讀樂譜檔；`viewer` 上傳時回 `403`。
- `score-files.slow-upload`：上傳速度每秒 200 KB 的成員約 4 分鐘上傳完 50 MB 的 PDF 樂譜檔。Client 在上傳途中 30 秒沒有送出資料，或整個上傳超過 10 分鐘時，server 回 `408`，`type` 是 `/problems/timeout`。上傳以外的請求仍在 30 秒逾時。
- `score-files.replace`：上傳同一個譜種與同一個樂譜格式的新檔案取代舊的。`.musicxml` 與 `.mxl` 是兩種格式，所以一種譜種能同時有兩者。沒有樂譜檔使用的檔案留在儲存中至少 24 小時，之後每小時執行的清理 task 刪除它。上傳中斷時留在 `staging/` 的暫存檔，清理 task 在 1 小時後刪除。
- `score-files.storage-down`：儲存無法讀寫時，上傳與下載回 `503`，作品列表照常回 `200`。
- `score-files.check-storage`：`selah check-storage` 為每個缺少或內容與 hash 不符的檔案印出一行 `missing <路徑>` 或 `changed <路徑>`，有任何一行時以非 0 結束。

## How to get to it (user POV)

在瀏覽器開啟 `http://localhost:18080/` 並以管理者登入，按「所有作品」，再按一件作品的「「<標題>」的樂譜」按鈕。API 的使用者對 `/api/v1/music-works/<id>/versions`、`/api/v1/versions/<id>/score-files/<譜種>` 與 `/api/v1/score-files/<id>/content` 發請求。維運者執行 `selah check-storage`。樂譜檔存在設定 `storage.dir` 的目錄，verify-selah 的 Launch 把它設為 `$STATE/score-files`。

## Driving it with verify-selah

Preconditions:

- `target/release/selah` 與 `frontend/apps/web/dist/` 是這個 commit 的建置。
- 資料庫有 `deploy/seed.sql` 的作品。
- Playwright 的 Chromium 已安裝。
- [README](README.md#所有-scenario-需要的狀態) 的登入的測試成員已建立，cookie 存在 `$STATE/cookie`。
- `$PG_BIN/psql` 可以以 `postgres` 連到 port `15432` 的資料庫。

以下的 `curl` 除了「未登入的下載」都帶 `-H "Cookie: $(cat "$STATE/cookie")"`，scenario 中省略不寫。`<work>` 是 `GET /api/v1/music-works?limit=1` 的第一件作品的 ID，`<version>` 是 `GET /api/v1/music-works/<work>/versions` 的第一個版本的 ID。Scenario：

- **上傳並閱讀**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm e2e`。`uploads a PDF score file and shows its JBIG2 and JPEG 2000 images under the CSP` 通過：上傳 `frontend/apps/web/e2e/scores/jbig2-jpx.pdf` 後頁面寫出「已上傳五線譜。」；「第 1 頁」的 canvas 中 JBIG2 影像的範圍有 8% 到 24% 的黑色像素，JPEG 2000 影像的範圍有超過 50% 的彩色像素；瀏覽器下載 `/pdfjs/jbig2.wasm` 與 `/pdfjs/openjpeg.wasm`；console 沒有 CSP 的訊息；axe 沒有回報違規。`rejects a file whose content is not a score` 通過。
- **上傳的驗證**：執行 `curl -sS -D - -X PUT -H 'Content-Type: application/pdf' --data-binary 'plain text' http://localhost:18080/api/v1/versions/<version>/score-files/staff`，回應是 `422`，body 的 `errors[0].code` 是 `unsupported_format`。以 `head -c 52428801 /dev/zero` 的輸出為 body 再送一次，回應是 `413`。
- **未登入的下載與 Range**：以 `--data-binary @frontend/apps/web/e2e/scores/jbig2-jpx.pdf` 上傳到 `<version>` 的 `staff`，回應是 `200`，body 有 `id`。不帶 cookie 執行 `curl -sS -D - http://localhost:18080/api/v1/score-files/<id>/content`，回應是 `401`。帶 cookie 與 `-H 'Range: bytes=0-4'` 再送一次，回應是 `206`、`content-range: bytes 0-4/1867` 與 body `%PDF-`。
- **viewer 閱讀但不能上傳**：執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "UPDATE member SET role = 'viewer' WHERE email = 'curl@selah.test'"`。以上一個 scenario 的 `<id>` 下載，回應是 `200`；上傳到 `<version>`，回應是 `403`。執行後以 `role = 'administrator'` 改回來。
- **慢速上傳**：執行 `{ printf '%%PDF-1.7\n'; head -c 52428000 /dev/zero; } > "$STATE/slow.pdf"`。執行 `curl -sS -o /dev/null -w '%{http_code} %{time_total}\n' --limit-rate 200k -X PUT -H 'Content-Type: application/pdf' --data-binary @"$STATE/slow.pdf" http://localhost:18080/api/v1/versions/<version>/score-files/staff`。輸出是 `200` 與約 256 秒。
- **上傳途中停止傳送**：執行 `{ printf '%%PDF-1.7\n'; sleep 45; } | curl -sS -w '\n%{http_code} %{time_total}\n' -T - -H 'Content-Type: application/pdf' http://localhost:18080/api/v1/versions/<version>/score-files/staff`。輸出是 `408` 與 body 的 `"type":"/problems/timeout"`。`$STATE/selah.jsonl` 中這個請求的 `request completed` 有 `"status":408` 與約 30000 的 `latency_ms`。把 `printf '%%PDF-1.7\n';` 拿掉再執行一次，client 完全不送 body，結果相同。
- **上傳超過 10 分鐘**：執行 `{ printf '%%PDF-1.7\n'; while sleep 20; do printf x; done; } | curl -sS -w '\n%{http_code} %{time_total}\n' -T - -H 'Content-Type: application/pdf' http://localhost:18080/api/v1/versions/<version>/score-files/staff`。輸出約 600 秒後出現，是 `408` 與 body 的 `"type":"/problems/timeout"`。
- **其他請求仍在 30 秒逾時**：執行 `sleep 45 | curl -sS -w '\n%{http_code} %{time_total}\n' -T - -X POST -H 'Content-Type: application/json' http://localhost:18080/api/v1/music-works`。輸出是 `408`，`$STATE/selah.jsonl` 中這個請求的 `latency_ms` 約 30000。
- **取代與清理**：以 `printf '%%PDF-1.7 replaced %s' "$(date +%s)"` 的輸出為 body 上傳到 `<version>` 的 `staff`，再重新啟動 `selah serve`（啟動時與之後每小時執行清理 task）。執行 `$PG_BIN/psql --host 127.0.0.1 --port 15432 --username postgres --dbname selah --command "SELECT encode(sha256, 'hex'), unused_since FROM stored_file WHERE unused_since IS NOT NULL"`：舊檔案的 hash 有 `unused_since`，`$STATE/score-files` 中仍有以它為名的檔案。以 `UPDATE stored_file SET unused_since = now() - interval '25 hours' WHERE unused_since IS NOT NULL` 把時間改早，並以 `touch -d '2 hours ago' "$STATE/score-files/staging/interrupted"` 建立一個中斷的上傳留下的暫存檔，再重新啟動 `selah serve`。`$STATE/score-files` 中不再有這個檔案與 `staging/interrupted`，`stored_file` 中不再有它的 row。
- **儲存無法讀寫**：執行 `chmod 000 "$STATE/score-files"`。上傳與下載都回 `503`，`GET /api/v1/music-works` 回 `200`。執行後以 `chmod 755` 改回來。
- **檢查儲存**：執行 `env -i SELAH_DATABASE__URL=postgres://selah_app@127.0.0.1:15432/selah SELAH_STORAGE__DIR="$STATE/score-files" target/release/selah check-storage; echo "exit $?"`。輸出只有一行 JSON log `every stored file is present and intact`，`exit 0`。把 `$STATE/score-files` 中的一個檔案附加一個 byte，另刪除另一個檔案，再執行一次。輸出有 `changed <路徑>` 與 `missing <路徑>` 各一行，`exit 1`。

## Gotchas

- 「取代與清理」與「檢查儲存」改動 `$STATE/score-files`，放在最後執行。「檢查儲存」之後，其他 scenario 下載被刪除或改動的檔案時回 `503` 或內容不符，原因不在 feature。
- `chmod 000` 對 root 沒有作用。以 root 執行 selah 時「儲存無法讀寫」回 `200`，看起來像 feature 壞了。
- 清理 task 第一次發現沒有樂譜檔使用一個檔案時只寫入 `unused_since`，24 小時後才刪除。沒有把 `unused_since` 改早就重新啟動時，檔案仍在，這是正確的結果。
- verify-selah 的 Launch 會重建 `$STATE`，所以「取代與清理」不重新 Launch，而以 `kill -TERM $(cat "$STATE/selah.pid")` 停止 selah，再以 `scripts/start.sh` 中啟動 `selah serve` 的同一個指令啟動它。
- `curl -T -` 等 stdin 結束才印出回應，所以「上傳途中停止傳送」與「其他請求仍在 30 秒逾時」的 `time_total` 約 45 秒；以 log 的 `latency_ms` 判斷 server 何時回應。
- 「慢速上傳」與「上傳超過 10 分鐘」各要等 4 到 10 分鐘，可以同時執行。
- 「上傳並閱讀」需要 Chromium 能解碼 WebAssembly。CSP 擋下 WebAssembly 時 PDF.js 改用 JavaScript 版的解碼器，畫面相同；scenario 以下載的 `/pdfjs/` 檔案分辨兩者。
- `viewer` 的 scenario 沒有把角色改回 `administrator` 時，之後以同一個 email 執行 README 的建立指令會失敗。
- k6 的「樂譜檔的第一個 byte」量測在 `.github/workflows/perf.yml` 排程執行，以 `k6 run deploy/perf/load.js` 在本機重跑時，結果受主機的負載影響。
