#!/usr/bin/env bash
# Installs the debug APK of the Tauri App on the running emulator, starts the App and checks that it shows its first
# screen, the form for the server URL. Writes the screenshot and the screen's view tree to the directory in $1.
set -euo pipefail

out=$1
package=io.github.saltchang.selah
mkdir -p "$out"
apk=$(find frontend/apps/app/src-tauri/gen/android/app/build/outputs/apk -name '*.apk' | head -n 1)
adb install -r "$apk"
adb shell monkey -p "$package" -c android.intent.category.LAUNCHER 1

# The heading of the first screen in English or in Traditional Chinese, whichever the emulator's locale picks.
for _ in $(seq 60); do
  adb shell uiautomator dump /sdcard/window.xml >/dev/null 2>&1 || true
  adb exec-out cat /sdcard/window.xml >"$out/window.xml" 2>/dev/null || true
  if grep -qE "Connect to your church|連線到教會的 selah" "$out/window.xml"; then
    adb exec-out screencap -p >"$out/first-screen.png"
    echo "The App shows its first screen."
    exit 0
  fi
  sleep 2
done
adb exec-out screencap -p >"$out/first-screen.png"
adb logcat -d >"$out/logcat.txt"
echo "The App did not show its first screen within 2 minutes."
exit 1
