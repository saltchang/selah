# Tauri App

成員在 Linux 桌面、Android 手機或 Android 平板的 selah App 輸入教會的 server 網址，在系統瀏覽器登入，再回到 App 看[首頁](home.md)、作品列表、[作品詳情](music-work-detail.md)與[版本詳情](version-detail.md)。App 以 bearer token 呼叫 API，token 存在作業系統的安全儲存。成員能在 App 登出。Server 的發行版太舊時，App 請成員聯絡維運者升級；server 的主版本比 App 支援的新時，App 請成員更新 App。

## Sub-features

- `tauri-app.server`：App 第一次啟動時顯示「連線到教會的 selah」表單，只接受 `https` 網址，以及這台裝置上的 server（`localhost`、`127.0.0.1` 或 `::1`）的 `http` 網址，並記住網址的 origin。
- `tauri-app.sign-in`：成員按下「在瀏覽器登入」後，系統瀏覽器開啟 `<server>/app-sign-in#code_challenge=<challenge>&state=<state>`。沒有登入的成員先看到登入方式，登入工作階段已結束的成員也一樣。已經登入的成員直接看到「允許 App 登入」。成員登入並按下「允許 App 登入」後，瀏覽器以 `selah://app-sign-in?code=<code>&state=<state>` 開回 App，App 以 code 與 PKCE verifier 呼叫 `POST /api/v1/app-sessions` 換得 token。以 Google 或登入連結登入時，見 [`google.app`](google-sign-in.md) 與 [`sign-in-link.app`](sign-in-link.md)。
- `tauri-app.process-ended`：App 把等待 deep link 的登入存在安全儲存。成員使用瀏覽器時，Android 可能銷毀 App 的 Activity，或結束 App 的程序。之後 deep link 重建 Activity 或啟動新的程序，App 完成登入並顯示首頁。一次登入只回應一個 deep link；登入開始 15 分鐘後，App 不再接受它的 deep link。
- `tauri-app.music-works`：App 以設計系統的元件、design token 與自架字型顯示作品列表，外觀與 web client 的列表相同。App 以 bearer token 讀樂譜檔，所以樂譜閱讀器與[存到裝置](offline.md)都能使用。App 讀得到 server 接受的最大樂譜檔，50 MiB。
- `tauri-app.search`：成員在 App [搜尋](search.md)作品與版本，並在輸入時看到建議，畫面與 web client 相同。
- `tauri-app.new-work`：管理者與編輯者在 App [新增作品](create-and-delete.md)，畫面與 web client 相同。
- `tauri-app.people`：成員在 App 開啟[人物頁與署名編輯](people.md)，畫面與 web client 相同。
- `tauri-app.service-mode`：成員在 App 開始[服事模式](service-mode.md)，畫面與 web client 相同。Android 的 App 以佔滿視窗的版面顯示它，不進入全螢幕。
- `tauri-app.membership`：管理者在 App 按下「後台」後看到成員頁。App 的 `/invitation#token=<token>` 顯示接受邀請頁，沒有「以 Google 登入」。管理者在 App 產生的連結指向 server 的網址。
- `tauri-app.sign-out`：成員按下「登出」後，server 結束 App 工作階段，App 刪除裝置上的 token 與離線儲存，並顯示登入畫面。舊的 token 之後得到 `401`。Server 無法連線時，App 保留 token，顯示原因，成員可以再登出一次。
- `tauri-app.bearer`：API 只對 `app` 登入工作階段的 token 接受 bearer token。以 `web` 登入工作階段的 token 當作 bearer token 時，API 回 `401`。
- `tauri-app.server-outdated`：成員按下「連線」時，App 送出 `POST /api/v1/app-sessions`。Server 回 `404` 時，server 沒有 App 登入，App 不記住網址並顯示「selah server 需要升級」。登入後，API 回應的 `Selah-Version` 比 App 支援的最舊發行版舊，或無法讀取時，App 也顯示同一個畫面。
- `tauri-app.app-outdated`：API 回應的 `Selah-Version` 的主版本比 App 支援的新時，App 顯示「App 需要更新」，請成員從 app store 更新 App。

## How to get to it (user POV)

成員安裝 Linux 的 deb 或 Android 的 APK，兩者都是 CI 的 artifact：`app-check` job 的 `selah-app-linux` 與 `android-check` job 的 `selah-app-android`。成員開啟 App，輸入 server 網址，按下「連線」，再按下「在瀏覽器登入」。

## Driving it with verify-selah

Preconditions:

- verify-selah 的 Launch 已完成，HTTP port 是 `18080`。
- Linux 的 scenario 需要 WebKitGTK 4.1、`webkit2gtk-driver`、`xvfb`、`gnome-keyring`、`xdg-utils` 與 `tauri-driver` 2.2.0。CI 的 `app-check` job 以 `cargo install` 安裝 `tauri-driver`，再把它與 App 交給 `image-check` job。`image-check` job 以 apt 安裝其他套件，再執行登入的 E2E。
- Android 的 scenario 需要 [verify-selah-android](../../.claude/skills/verify-selah-android/SKILL.md) 的 Android 環境，以及這個 commit 的 debug APK 已安裝在裝置上。
- 實機檢查表需要一支 Android 手機、一台 Android 平板，以及手機與平板都連得到、執行這個 commit 的建置的 selah。這個 selah 以 `https` 提供服務，憑證要受公開信任，因為 App 只對這台裝置上的 server 接受 `http`，也不讀裝置的憑證儲存。

Scenario：

- **Web client 交出 App 授權碼，App 登出後舊的 token 失效，web 的 token 不能當 bearer token**：執行 `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_PSQL="<psql 指令>" pnpm e2e e2e/app-sign-in.spec.ts`。5 個測試都通過：沒有登入的瀏覽器開啟 `/app-sign-in` 時先看到登入頁，以密碼登入後只按一次「允許 App 登入」就得到連結；登入工作階段已被撤銷、仍有 session cookie 的瀏覽器也一樣；「允許 App 登入」後的「開啟 selah App」連結以 `selah:` 開頭並帶回 `state`；以 code 與 verifier 呼叫 `POST /api/v1/app-sessions` 回 `201`；以它的 token 讀 `GET /api/v1/music-works` 回 `200` 與 `Selah-Version`；以這個 token 呼叫 `DELETE /api/v1/session` 回 `204`，之後以它讀 `GET /api/v1/music-works` 回 `401`，同一個瀏覽器的 web 登入工作階段仍回 `200`；以 web 登入工作階段的 token 當 bearer token 回 `401`。
- **在 Linux 桌面，App 的程序結束後完成登入，再登出**：執行下列指令。`tauri-app.spec.ts` 的測試通過：App 開啟登入頁後，測試結束 App 的程序；啟用 TOTP 的成員以密碼與 TOTP 碼登入並允許後，deep link 交給重新啟動的 App，App 的列表有 50 筆；開啟第一件作品後，side panel 列出它的 4 個版本；開啟第一個版本後，side panel 顯示它的編號、版本類型與 4 個段落的歌詞；按「只看歌詞」後，純歌詞檢視顯示同樣的 4 個段落；成員關閉 side panel，管理者按下「後台」後，App 顯示成員與邀請的表格；成員開啟全螢幕的搜尋並輸入 `0001` 後，App 列出建議；App 開啟新增作品頁並輸入既有的標題後，頁面列出標題相同的作品；App 開啟人物頁後，頁面列出人物署名的作品；App 開啟該作品並按「編輯署名」後，畫面有人物的欄位；App 開啟樂譜頁後，樂譜閱讀器顯示 PDF 樂譜檔的第一頁；App 開始[服事模式](service-mode.md)後，畫面顯示樂譜的第一頁；App 開啟接受邀請頁後，頁面顯示受邀的 email；成員按下「登出」後，App 顯示登入畫面；再重新啟動 App，App 仍顯示登入畫面。

  ```sh
  export SELAH_URL=http://localhost:18080 SELAH_APP_SERVER=http://127.0.0.1:18080 \
    SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_APP="$PWD/frontend/apps/app/src-tauri/target/debug/selah-app" \
    SELAH_APP_OPENED="$STATE/opened.txt" PATH="$STATE/bin:$PATH"
  mkdir -p "$STATE/bin"
  printf '#!/bin/sh\necho "$1" >> "$SELAH_APP_OPENED"\n' > "$STATE/bin/xdg-open" && chmod +x "$STATE/bin/xdg-open"
  xvfb-run --auto-servernum dbus-run-session -- sh -c '
    printf selah | gnome-keyring-daemon --unlock --components=secrets > /dev/null
    tauri-driver &
    pnpm --filter web exec playwright test --project member --no-deps e2e/tauri-app.spec.ts'
  ```

- **需要更新的是 server 或 App，以及大於 10 MB 的回應**：執行 `pnpm --filter app test` 與在 `frontend/apps/app/src-tauri` 執行 `cargo test --locked`。`App.test.tsx` 的測試通過：App 收到 `server-outdated` 事件後顯示「selah server 需要升級」，收到 `app-outdated` 事件後顯示「App 需要更新」；按下「登出」後顯示登入畫面。`tauri.test.ts` 的測試通過：App 讀到 11 MiB 的 body，每個 byte 都相同；server 登出成功或已經沒有這個工作階段時才呼叫 `forget_session`。`server::tests` 的測試通過：`outdated` 對比 `0.1.0` 舊或無法讀取的發行版回 server，對主版本較新的發行版回 App；`lacks_app_sign_in` 只把 `404` 當成沒有 App 登入。`sign_in::tests` 的測試通過：等待中的登入在 15 分鐘內從保存的值還原，15 分鐘以後不還原。
- **Android 模擬器顯示第一個畫面**：在 CI 的 `android-check` job 執行。`.github/ci/android-first-screen.sh` 印出 `The App shows its first screen.`，artifact `android-first-screen` 的 `first-screen.png` 顯示「連線到教會的 selah」表單。
- **在 Android 裝置，Activity 被銷毀或程序結束後完成登入**：照 verify-selah-android 的 Run the flows 執行 `e2e/android-app.spec.ts`。4 個測試都通過，每個測試結束時 App 的列表有 50 筆：
  1. App 的程序持續執行。
  2. 「不保留活動」開啟。
  3. App 留在「最近使用的應用程式」中，測試以 `am kill` 結束 App 的程序。
  4. 測試從「最近使用的應用程式」移除 App 的 task，並結束 App 的程序。
- **實機檢查表**：在 Android 手機與 Android 平板各做一次下列步驟，並錄影：
  1. 從 `selah-app-android` artifact 安裝 APK，開啟 selah App。畫面顯示「連線到教會的 selah」。
  2. 輸入 server 網址，按下「連線」。畫面顯示「登入」與「在瀏覽器登入」。
  3. 按下「在瀏覽器登入」。系統瀏覽器開啟登入頁。
  4. 在瀏覽器登入，按下一次「允許 App 登入」，再按下「開啟 selah App」。系統回到 selah App。
  5. App 顯示首頁。關閉 App 再開啟，App 不必再登入就顯示首頁。
  6. 在 Android 的「開發人員選項」開啟「不保留活動」，讓 Android 在 App 離開畫面時銷毀 App 的 Activity。按下「登出」，再按下「在瀏覽器登入」。在瀏覽器以 Google 或登入連結登入，按下「允許 App 登入」與「開啟 selah App」。App 顯示首頁。完成後關閉「不保留活動」。
  7. 開啟一件作品中大於 10 MB 的 PDF 樂譜檔。樂譜閱讀器顯示第一頁。
  8. 按下「登出」。App 顯示登入畫面。關閉 App 再開啟，App 仍顯示登入畫面。

## Gotchas

- 沒有 X 顯示或 D-Bus session 時，App 無法啟動，Linux 的 scenario 失敗，原因不在 feature。`xvfb-run` 與 `dbus-run-session` 提供兩者。
- Secret Service 沒有解鎖時，App 存不了 token，Linux 的 scenario 停在登入，原因不在 feature。
- `XDG_CONFIG_HOME` 的資料夾已有 App 記住的 server 網址時，App 不顯示「連線到教會的 selah」，`tauri-app.spec.ts` 因此逾時，原因不在 feature。
- App 以 `xdg-open` 開啟登入頁。`$STATE/bin` 不在 `PATH` 的最前面時，系統的 `xdg-open` 開啟真的瀏覽器，`opened.txt` 沒有網址，Linux 的 scenario 失敗。`xdg-open` 在有 X 顯示時先用桌面預設的瀏覽器，不讀 `BROWSER`。
- 在 Linux 桌面的 scenario，`SELAH_APP_SERVER` 與 `SELAH_URL` 的 host 不同。兩者相同時，瀏覽器已有登入工作階段，不顯示登入頁，測試因此逾時。
- App 不信任 Caddy 的 certificate authority，所以 `SELAH_APP_SERVER` 指向 selah 的 HTTP port，不經過 Caddy。
- `adb devices` 沒有列出狀態是 `device` 的裝置，或裝置上的 App 不是這個 commit 的建置時，Android 的 scenario 失敗或測到舊的 App，原因不在 feature。
- 沒有設定 `SELAH_ANDROID=1` 時，`android-app.spec.ts` 跳過 4 個測試，Playwright 仍回報成功。
- 手機與平板連不到 server 時，實機檢查表停在步驟 2 或 4，原因不在 feature。
- Android 裝置以 PIN 上鎖時，瀏覽器沒有開啟 server 的分頁，Android 的 scenario 失敗，原因不在 feature。
- 裝置凍結背景的瀏覽器時，瀏覽器的 DevTools socket 接受連線，但不回應。`android-app.spec.ts` 連瀏覽器之前先把瀏覽器叫到前景。之後 6 次連線都沒有回應時，Android 的 scenario 失敗，原因不在 feature。
- 步驟 7 需要 server 上有大於 10 MB 的 PDF 樂譜檔。沒有時，以網頁上傳一個。
- `server-outdated` 與 `app-outdated` 的 scenario 只測 App 的判斷與畫面，沒有讓 App 連到真的舊發行版或更新的主版本。v0.2.0 以前的發行版對不認得的 `/api` 路徑回 `404`，`backend/crates/api/src/lib.rs` 的 `/api/{*path}` route 仍是這樣。
