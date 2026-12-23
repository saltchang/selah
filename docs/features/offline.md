# 離線

成員把一件作品與它的 PDF 樂譜檔存到裝置後，斷網時仍能在 web client 或 Tauri App 開啟作品與樂譜檔。Web client 的 service worker 只快取 app shell，作品、版本與樂譜檔存在 IndexedDB 的離線儲存。成員登出，或 server 撤銷這台裝置的登入工作階段時，client 刪除離線儲存。

## Sub-features

- `offline.save`：作品列表的每件作品有「把「<標題>」存到裝置」按鈕。按下後，client 在一個 IndexedDB transaction 中存作品、它的每個版本與每個 PDF 樂譜檔，頁面寫出「已把「<標題>」存到裝置。」。
- `offline.open`：作品列表上方的「已存到裝置」區塊只讀離線儲存。每件已存的作品有「「<標題>」已存的樂譜」按鈕，樂譜閱讀器從離線儲存讀樂譜檔，斷網時也能開啟。斷網時開啟已存作品的網址，[作品詳情](music-work-detail.md)顯示標題與版本，[版本詳情](version-detail.md)顯示版本的全部欄位，[純歌詞檢視](lyrics.md)顯示版本的歌詞。
- `offline.app-shell`：Web client 在連線時開過一次後，斷網時重新載入仍顯示頁面。Service worker 不快取 `/api/` 與 `/health/` 的回應；頁面的導覽先走網路，斷網時才用快取的 `index.html`。
- `offline.save-failed`：裝置無法儲存（如空間不足）時，頁面寫出「「<標題>」無法離線使用。」，離線儲存沒有這件作品。
- `offline.sign-out`：成員登出後，client 刪除整個離線儲存。登出時連不上 server，成員仍在登入狀態，client 保留離線儲存。
- `offline.session-revoked`：Server 對已撤銷的登入工作階段回 `401` 與 `/problems/session-revoked`。Client 從任何一個 API 回應收到它時，先刪除整個離線儲存：作品列表改顯示登入頁，樂譜閱讀器與作品表單寫出「這台裝置已被登出。請重新登入。」。登入工作階段過期時 server 回 `/problems/unauthenticated`，client 保留離線儲存。

## How to get to it (user POV)

成員在 web client 或 Tauri App 登入，在作品列表按一件作品的「把「<標題>」存到裝置」。斷網後開啟 web client 或 App，在「已存到裝置」區塊按「「<標題>」已存的樂譜」，再按「閱讀<譜種>」。

## Driving it with verify-selah

Preconditions:

- verify-selah 的 Launch 已完成，HTTP port 是 `18080`。
- `SELAH_PSQL` 是以 superuser 連到 Launch 的 PostgreSQL 的 `psql` 指令，例如 `"$PG_BIN/psql --quiet --set ON_ERROR_STOP=1 --host 127.0.0.1 --port 15432 --username postgres --dbname selah"`。撤銷的 scenario 以它設定 `session.revoked_at`。
- WebKit 的 scenario 需要 Playwright 的 WebKit 與它的系統套件。CI 的 `image-check` job 安裝它們。
- 實機檢查表需要一支 Android 手機、一台 Android 平板，以及手機與平板都連得到、以 `https` 提供服務、執行這個 commit 的建置的 selah。

Scenario：

- **存到裝置後斷網開啟作品與 PDF 樂譜檔（Chromium）**：執行 `SELAH_URL=http://127.0.0.1:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="<psql 指令>" pnpm e2e -- --project member e2e/offline.spec.ts`。7 個測試都通過：斷網重新載入後，「已存到裝置」區塊的樂譜閱讀器顯示「第 1 頁」；作品詳情寫出背景說明與詮釋說明需要連線；作品的版本詳情顯示編號與版本類型，沒有可用的「編輯」按鈕；已存版本的純歌詞檢視顯示歌詞；先捲動列表再斷網時，恢復連線後 side panel 保持開啟；IndexedDB 的 `put` 失敗時頁面寫「「<標題>」無法離線使用。」；登出後與撤銷後的下一次連線，`selah-offline` 資料庫的 `works` 與 `score-files` 都是 0 筆，再登入時沒有「已存到裝置」區塊。
- **同樣的 7 個測試在 WebKit 通過**：在 CI 的 `image-check` job 執行，`webkit` project 只跑 `e2e/offline.spec.ts`。在本機以 `--project webkit` 取代 `--project member` 重跑。
- **App 斷網開啟已存的作品（Android 實機檢查表）**：在 Android 手機與 Android 平板各做一次下列步驟，並錄影：
  1. 從 `selah-app-android` artifact 安裝 APK，依 [Tauri App](tauri-app.md) 的實機檢查表登入。App 顯示作品列表。
  2. 按一件有 PDF 樂譜檔的作品的「把「<標題>」存到裝置」。畫面寫出「已把「<標題>」存到裝置。」。
  3. 開啟飛航模式，關閉 App 再開啟。
  4. 在「已存到裝置」區塊按「「<標題>」已存的樂譜」，再按「閱讀<譜種>」。樂譜閱讀器顯示樂譜的每一頁。
- **Chrome 斷網開啟已存的作品（Android 實機檢查表）**：在 Android 手機與 Android 平板各做一次下列步驟，並錄影：
  1. 在 Chrome 開啟 selah 的網址並登入。頁面顯示作品列表。
  2. 按一件有 PDF 樂譜檔的作品的「把「<標題>」存到裝置」。頁面寫出「已把「<標題>」存到裝置。」。
  3. 開啟飛航模式，在 Chrome 重新載入頁面。
  4. 在「已存到裝置」區塊按「「<標題>」已存的樂譜」，再按「閱讀<譜種>」。樂譜閱讀器顯示樂譜的每一頁。

## Gotchas

- 沒有設定 `SELAH_PSQL` 時，撤銷的測試以 `deploy/compose.yaml` 的 PostgreSQL 執行 SQL；verify-selah 的 Launch 沒有那個 container，測試失敗，原因不在 feature。
- Service worker 只在 secure context 註冊：`https` 或 `127.0.0.1`、`localhost`。以其他 `http` 網址開啟 web client 時，斷網重新載入顯示瀏覽器的錯誤頁，原因不在 feature。
- Chromium 在憑證錯誤時不註冊 service worker，即使設了 `ignoreHTTPSErrors`。CI 經 Caddy 的自簽憑證連線，所以 `member` project 加上 `--ignore-certificate-errors`。
- `vite dev` 不產生 `sw.js`，web client 也不註冊 service worker。在 `vite dev` 斷網重新載入失敗，這是正確的結果；離線的 scenario 要用建置後的 web client。
- 儲存失敗的測試以 init script 讓 `IDBObjectStore.prototype.put` 拋出 `QuotaExceededError`，沒有真的把裝置的空間用完。
- 手機與平板連不到 server 時，實機檢查表停在步驟 1，原因不在 feature。
