# Tauri App

成員在 Linux 桌面、Android 手機或 Android 平板的 selah App 輸入教會的 server 網址，在系統瀏覽器登入，再回到 App 看作品列表。App 以 bearer token 呼叫 API，token 存在作業系統的安全儲存。Server 的發行版太舊時，App 請成員聯絡維運者升級。

## Sub-features

- `tauri-app.server`：App 第一次啟動時顯示「連線到教會的 selah」表單，只接受 `https` 網址，以及這台裝置上的 server（`localhost`、`127.0.0.1` 或 `::1`）的 `http` 網址，並記住網址的 origin。
- `tauri-app.sign-in`：成員按下「在瀏覽器登入」後，系統瀏覽器開啟 `<server>/app-sign-in#code_challenge=<challenge>&state=<state>`。成員登入並按下「允許 App 登入」後，瀏覽器以 `selah://app-sign-in?code=<code>&state=<state>` 開回 App，App 以 code 與 PKCE verifier 呼叫 `POST /api/v1/app-sessions` 換得 token。
- `tauri-app.music-works`：登入後 App 顯示作品列表，與 web client 的列表相同。App 以 bearer token 讀樂譜檔，所以樂譜閱讀器與[存到裝置](offline.md)都能使用。App 讀不到超過 10 MB 的樂譜檔，這件作品存到裝置時顯示無法離線使用。
- `tauri-app.bearer`：API 只對 `app` 登入工作階段的 token 接受 bearer token。以 `web` 登入工作階段的 token 當作 bearer token 時，API 回 `401`。
- `tauri-app.server-outdated`：成員按下「連線」時，App 送出 `POST /api/v1/app-sessions`。Server 回 `404` 時，server 沒有 App 登入，App 不記住網址並顯示「selah server 需要升級」。登入後，API 回應的 `Selah-Version` 不是 App 支援的發行版時，App 也顯示同一個畫面。

## How to get to it (user POV)

成員安裝 Linux 的 deb 或 Android 的 APK，兩者都是 CI 的 artifact：`image` job 的 `selah-app-linux` 與 `android` job 的 `selah-app-android`。成員開啟 App，輸入 server 網址，按下「連線」，再按下「在瀏覽器登入」。

## Driving it with verify-selah

Preconditions:

- verify-selah 的 Launch 已完成，HTTP port 是 `18080`。
- Linux 的 scenario 需要 WebKitGTK 4.1、`webkit2gtk-driver`、`xvfb`、`gnome-keyring`、`xdg-utils` 與 `tauri-driver` 2.2.0。CI 的 `image` job 以 apt 與 `cargo install` 安裝它們。
- 實機檢查表需要一支 Android 手機、一台 Android 平板，以及手機與平板都連得到、執行這個 commit 的建置的 selah。這個 selah 以 `https` 提供服務，憑證要是裝置信任的憑證，因為 App 只對這台裝置上的 server 接受 `http`。

Scenario：

- **Web client 交出 App 授權碼，web 的 token 不能當 bearer token**：執行 `SELAH_URL=http://127.0.0.1:18080 SELAH_CREATE_ADMIN="$STATE/create-admin" pnpm e2e -- e2e/app-sign-in.spec.ts`。2 個測試都通過：「允許 App 登入」後的「開啟 selah App」連結以 `selah:` 開頭並帶回 `state`；以 code 與 verifier 呼叫 `POST /api/v1/app-sessions` 回 `201`；以它的 token 讀 `GET /api/v1/music-works` 回 `200` 與 `Selah-Version`；以 web 登入工作階段的 token 當 bearer token 回 `401`。
- **在 Linux 桌面登入 App 並看到作品列表**：執行下列指令。`tauri-app.spec.ts` 的測試通過：App 開啟登入頁，成員登入並允許後，deep link 交回 App，App 的列表有 50 筆。

  ```sh
  export SELAH_URL=http://127.0.0.1:18080 SELAH_APP_SERVER=http://127.0.0.1:18080 \
    SELAH_CREATE_ADMIN="$STATE/create-admin" SELAH_APP="$PWD/frontend/apps/app/src-tauri/target/debug/selah-app" \
    SELAH_APP_OPENED="$STATE/opened.txt" PATH="$STATE/bin:$PATH"
  mkdir -p "$STATE/bin"
  printf '#!/bin/sh\necho "$1" >> "$SELAH_APP_OPENED"\n' > "$STATE/bin/xdg-open" && chmod +x "$STATE/bin/xdg-open"
  xvfb-run --auto-servernum dbus-run-session -- sh -c '
    printf selah | gnome-keyring-daemon --unlock --components=secrets > /dev/null
    tauri-driver &
    pnpm --filter web exec playwright test --project member --no-deps e2e/tauri-app.spec.ts'
  ```

- **Server 的發行版太舊**：執行 `pnpm --filter app test` 與在 `frontend/apps/app/src-tauri` 執行 `cargo test --locked`。`App.test.tsx` 的 server-outdated 測試通過：App 收到 `server-outdated` 事件後顯示「selah server 需要升級」；`server::tests` 的測試通過：`supports` 不接受比 `0.1.0` 舊或主版本不同的發行版；`lacks_app_sign_in` 只把 `404` 當成沒有 App 登入。
- **Android 模擬器顯示第一個畫面**：在 CI 的 `android` job 執行。`.github/ci/android-first-screen.sh` 印出 `The App shows its first screen.`，artifact `android-first-screen` 的 `first-screen.png` 顯示「連線到教會的 selah」表單。
- **實機檢查表**：在 Android 手機與 Android 平板各做一次下列步驟，並錄影：
  1. 從 `selah-app-android` artifact 安裝 APK，開啟 selah App。畫面顯示「連線到教會的 selah」。
  2. 輸入 server 網址，按下「連線」。畫面顯示「登入」與「在瀏覽器登入」。
  3. 按下「在瀏覽器登入」。系統瀏覽器開啟「登入 selah App」頁。
  4. 在瀏覽器登入，按下「允許 App 登入」，再按下「開啟 selah App」。系統回到 selah App。
  5. App 顯示作品列表。關閉 App 再開啟，App 不必再登入就顯示作品列表。

## Gotchas

- 沒有 X 顯示或 D-Bus session 時，App 無法啟動，Linux 的 scenario 失敗，原因不在 feature。`xvfb-run` 與 `dbus-run-session` 提供兩者。
- Secret Service 沒有解鎖時，App 存不了 token，Linux 的 scenario 停在登入，原因不在 feature。
- App 以 `xdg-open` 開啟登入頁。`$STATE/bin` 不在 `PATH` 的最前面時，系統的 `xdg-open` 開啟真的瀏覽器，`opened.txt` 沒有網址，Linux 的 scenario 失敗。`xdg-open` 在有 X 顯示時先用桌面預設的瀏覽器，不讀 `BROWSER`。
- App 不信任 Caddy 的 certificate authority，所以 `SELAH_APP_SERVER` 指向 selah 的 HTTP port，不經過 Caddy。
- 手機與平板連不到 server 時，實機檢查表停在步驟 2 或 4，原因不在 feature。
- `server-outdated` 的 scenario 只測 App 的判斷與畫面，沒有讓 App 連到真的舊發行版。v0.2.0 以前的發行版對不認得的 `/api` 路徑回 `404`，`backend/crates/api/src/lib.rs` 的 `/api/{*path}` route 仍是這樣。
