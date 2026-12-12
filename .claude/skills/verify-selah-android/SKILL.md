---
name: verify-selah-android
description: Verify the selah Tauri App on an Android device without CI - build a debug APK on the development machine, install it over adb, and run the App's sign-in flows on the device with Playwright, including the flows where Android ends the App's process. Use when a change touches frontend/apps/app (its Rust code, its webview or its Android project), or a scenario in docs/features/tauri-app.md says to run the App on Android.
---

# Verify selah on Android

This skill builds the App for Android, installs it on an Android device, and drives it from the development machine. The App's webview, the member's browser and Android itself are all reached through adb, so nobody has to touch the device during a run. The flows to check are in [docs/features/tauri-app.md](../../../docs/features/tauri-app.md).

Paths below are relative to the root of the worktree under test. `$SKILL` is `.claude/skills/verify-selah-android`. `$ANDROID` is a directory outside the repo for the Android tools, such as `~/Android`. Start selah with [verify-selah](../verify-selah/SKILL.md) first: its `$STATE` and HTTP port `18080` are used below.

When `~/.config/selah/android-device.md` exists, read it before you start. It holds the device, the SSH connection and the tool paths of this development machine, which stay out of the repo. Keep it up to date when they change.

## The Android environment

The device is a real Android phone or tablet. An emulator works the same way, but it needs hardware virtualization (`/dev/kvm`): without it, a software-emulated emulator did not finish booting in 73 minutes.

Use a device that stays in one place, connected to a charger and a Wi-Fi network, as a test device that is always ready. Use the device only for tests, and sign in to no personal account on it: its adb server stays open and its screen never locks. The adb server runs on the device itself, so the device can stay away from the development machine:

1. On the device, turn on Developer options, then Wireless debugging. Wireless debugging needs a Wi-Fi network.
2. Install Termux on the device, and `android-tools` and `openssh` in it (`pkg install android-tools openssh`), or `adb` (version 30 or later) and `openssh-client` in a Debian of `proot-distro`.
3. Pair once: open "Pair device with pairing code", show Termux and Settings side by side in split screen, and run `adb pair 127.0.0.1:<pairing port> <code>`.
4. Connect: `adb connect 127.0.0.1:<port>`, with the port that the Wireless debugging screen shows. The port changes each time Wireless debugging turns on.
5. Run `termux-wake-lock` in Termux, and set the battery use of Termux to unrestricted.
6. Turn on 「保持清醒」 (Stay awake) in Developer options, or run `adb shell settings put global stay_on_while_plugged_in 7`. The screen then stays on while the device charges, so the screen lock never starts, and the device keeps its PIN and biometrics. The setting stays after a restart.
7. Open an SSH connection from the device to the development machine, and keep it open:

   ```sh
   ssh -i ~/.ssh/<key> -N -R 5037:127.0.0.1:5037 -L 18080:127.0.0.1:18080 <user>@<development machine>
   ```

   - `-R 5037` gives the device's adb server to `adb` on the development machine.
   - `-L 18080` lets the App on the device reach selah at `http://127.0.0.1:18080`. The App accepts `http` only for a server on its own device.

Give the device a key that can only forward these two ports, because a stolen key then opens no shell. Put it in `~/.ssh/authorized_keys` on the development machine as:

```
restrict,port-forwarding,permitlisten="5037",permitopen="127.0.0.1:18080",command="/usr/bin/false" ssh-ed25519 AAAA... <name>
```

`-R 5037` opens the device's adb server on the loopback address of the development machine, so every process and user on that machine can control the device while the connection is open. Use a development machine that only you use. Otherwise close the SSH connection after each run.

The SSH server must allow remote forwarding for that user (`AllowTcpForwarding all` or `remote`, with `PermitListen 5037`).

The environment is ready when `adb devices` on the development machine lists the device as `device`. With the pairing done, steps 4 to 7 took about 2 minutes. After the device restarts, Wireless debugging is off and the device is locked: the owner of the device unlocks it and does steps 4 and 7 again.

## Build

1. Install, once, the Android command-line tools, `platform-tools`, `build-tools;35.0.0`, `platforms;android-36` and `ndk;29.0.14206865` under `$ANDROID/Sdk` with `sdkmanager`, a JDK 17 in `$ANDROID/jdk`, and the Rust target of the device: `rustup target add aarch64-linux-android` (or `x86_64-linux-android` for an emulator).
2. Build a debug APK. Gradle and the Kotlin compiler each want 2 GB by default, so `$ANDROID/gradle/gradle.properties` caps them:

   ```properties
   org.gradle.jvmargs=-Xmx1024m -XX:MaxMetaspaceSize=640m
   kotlin.compiler.execution.strategy=in-process
   org.gradle.workers.max=2
   org.gradle.daemon=false
   ```

   ```sh
   export JAVA_HOME=$ANDROID/jdk ANDROID_HOME=$ANDROID/Sdk NDK_HOME=$ANDROID/Sdk/ndk/29.0.14206865 \
     PATH=$ANDROID/jdk/bin:$PATH GRADLE_USER_HOME=$ANDROID/gradle \
     CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_DEV_STRIP=debuginfo
   APK=frontend/apps/app/src-tauri/gen/android/app/build
   rm -rf $APK/outputs/apk $APK/intermediates/apk $APK/intermediates/incremental/packageUniversalDebug
   cd frontend/apps/app && systemd-run --user --scope -q -p MemoryMax=2000M -p MemorySwapMax=0 -- \
     pnpm tauri android build --debug --apk --target aarch64 --ci
   ```

   The APK is `$APK/outputs/apk/universal/debug/app-universal-debug.apk`, about 44 MB.

   - `CARGO_PROFILE_DEV_DEBUG=0` leaves out the Rust debug information, which makes the APK about 160 MB.
   - The `rm` makes Gradle package the APK again from the start. Gradle otherwise keeps the space of the old native library inside the APK, and the APK stays at 160 MB.

3. Install it: `adb install -r <apk>`. The APK under `$APK` is the output of the last build, whichever commit it came from. When you are not sure which build it is, build again. The debug key of this machine signs the APK, so Android refuses to install it over an App signed by another key. Then `adb uninstall io.github.saltchang.selah` first: it deletes the App's server URL and session on the device, so ask the owner of the device before you run it.

## Run the flows

`frontend/apps/web/e2e/android-app.spec.ts` runs the four sign-in flows of `tauri-app.process-ended` one after another: the App's process keeps running; 「不保留活動」 is on; Android ends the App's process while the App stays in recents; the member swipes the App away from recents. Each flow signs the App out, presses 「在瀏覽器登入」, signs in and allows the App in the device's browser, does to the App what its flow names, and opens the 「開啟 selah App」 link. The test passes when the App then shows 50 music works.

```sh
SELAH_ANDROID=1 SELAH_URL=http://127.0.0.1:18080 SELAH_APP_SERVER=http://127.0.0.1:18080 \
  SELAH_CREATE_ADMIN="$STATE/create-admin" systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 -- \
  pnpm --filter web exec playwright test --project member --no-deps e2e/android-app.spec.ts
```

The test connects to the App's webview with Playwright's `_android`. It connects to the browser through its DevTools socket `chrome_devtools_remote`, which Chrome and Brave both open. Before each flow it brings the browser that opens the server's links to the front and closes the tabs of this server. It changes nothing else in the browser.

To look at the device yourself:

| Goal | Command |
| --- | --- |
| See what is on the screen | `adb shell uiautomator dump /data/local/tmp/ui.xml && adb shell cat /data/local/tmp/ui.xml`, then read the `text` attributes |
| See which activity is in front | `adb shell dumpsys activity activities \| grep topResumedActivity` |
| See whether the App's process runs | `adb shell pidof io.github.saltchang.selah` |
| Read the App's log | `adb logcat -d --pid=$(adb shell pidof io.github.saltchang.selah)` |

## Evidence

Save the output of the Playwright run as `android-e2e.txt` in the evidence directory. Playwright writes failures to `frontend/apps/web/test-results/`.

## Gotchas

- `adb forward` opens its port on the machine of the adb server, which is the device here. Reach a socket on the device through `device.open("localabstract:<name>")` of Playwright's `_android`, as the test does.
- Playwright's locators time out in the App's webview. Read and change its DOM with `page.evaluate`.
- Clicking the 「開啟 selah App」 link with Playwright waits for a navigation that never comes, because the link leaves the browser. Dispatch the click event instead.
- 「不保留活動」 alone does not end the App's process: Android destroys the activity, and the process keeps running. To test a new process, end it with `am kill` or remove the App's task.
- The SSH connection carries everything between the development machine and the device, and its speed depends on the route. A phone on a long route reached about 50 KB per second from the development machine, with 13% of the packets sent again, and a tablet on a fixed Wi-Fi network reached about 13 MB per second. Check the speed with `adb push` of a 20 MB file before you plan many installs.
- When an install over a slow connection times out, adb stops answering. Run `adb kill-server` and `adb connect` on the device again.
- When the device locks with a PIN, the browser opens no tab for the server, and the first test fails. See step 6 of the Android environment.
- Some devices freeze an app in the background: a Samsung tablet froze the browser 68 seconds after it left the screen. A frozen browser accepts a connection on its DevTools socket and never answers, so the test brings the browser to the front before it connects. To see whether the browser is frozen, run `adb shell 'grep freezer /proc/$(pidof <browser package>)/cgroup'`: a frozen process is in `freezer:/frozen`.
- When opening the DevTools socket takes more than 10 seconds, or the browser does not answer within 30 seconds, the test connects again, up to 6 times.
- The test leaves 「不保留活動」 off. When a run stops in the middle, turn it off with `adb shell settings put global always_finish_activities 0`.

## Measured times

Measured on a development machine with 2 build cores, with a phone on a long route and with a tablet on a fixed Wi-Fi network. Building the APK after a change to the App's Rust code took 96 seconds on that machine.

| Step | Phone | Tablet |
| --- | --- | --- |
| Make the Android environment ready the first time, pairing included | about 10 minutes | about 20 minutes |
| Make the Android environment ready, pairing already done (steps 4 to 7) | about 2 minutes | about 2 minutes |
| Install the APK | 30 minutes | 9 seconds |
| Run the four flows | 124 seconds | 45 to 77 seconds |
| From a change to the App's code to the result of the four flows | about 34 minutes | about 3 minutes |

## Cleanup

Turn off 「不保留活動」. On a device that is not a test device that is always ready, also turn off 「保持清醒」, close the SSH connection and turn off Wireless debugging. Keep `$ANDROID`, the Gradle and Rust build output, and the evidence.
