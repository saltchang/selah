# Spike: offline PWA with vite-plugin-pwa and IndexedDB

This spike checks the offline storage row of the [decision table](https://github.com/saltchang/selah/blob/main/docs/architecture/decisions.md) in a real browser:

1. The service worker that `vite-plugin-pwa` generates serves the app shell when the device is offline.
2. IndexedDB stores score files as `Blob` values, and the app reads them offline.
3. The time to save and read the score files of a playlist.
4. Whether the browser grants persistent storage without a prompt.

The spike is not product code. It stays on the `spike/offline-pwa` branch and the `spike-offline-pwa` tag.

## Layout

| Path | Contents |
| --- | --- |
| `vite.config.ts` | `VitePWA` in `generateSW` mode. It precaches the app shell and leaves `scores/` out of the precache. |
| `src/offline-store.ts` | The IndexedDB store for score files. |
| `src/main.ts` | Saves 20 copies of a 3 MB PDF, the files of a long playlist, and shows what is saved. |
| `make-scores.mjs` | Writes the 3 MB PDF, so the spike has no copyrighted score. |
| `tests/offline.spec.ts` | The Playwright test: go online, save, go offline, reload, check. |

## Run

Requirements: Node.js 22 or later. The script downloads Chromium for Playwright 1.49.1 when it is missing.

```sh
spikes/offline-pwa/run.sh
```

## Result

Observed on 2026-12-03 with Vite 8.4.1, vite-plugin-pwa 2.0.0, Playwright 1.49.1 and its headless Chromium, on a shared Linux host with 6 vCPUs:

```text
PWA v2.0.0
mode      generateSW
precache  5 entries (10.86 KiB)

[page] saved 20 files in 210 ms
offline: 20 files, 62923040 bytes, application/pdf, read in 44 ms
persistent storage: false
[page] Failed to load resource: net::ERR_INTERNET_DISCONNECTED
  1 passed (7.6s)
```

## Findings

1. After one online visit, the service worker serves the app shell offline. The precache holds only the shell (5 files, 10.86 KiB), so a new release downloads little.
2. IndexedDB keeps the `Blob` and its `application/pdf` type. Saving 20 files (63 MB) took 210 ms, and reading them all took 44 ms.
3. A score file that the app did not save is not available offline (`ERR_INTERNET_DISCONNECTED`). The service worker does not cache score files at run time; the offline store holds them, so the app knows which files are on the device.
4. Headless Chromium did not grant persistent storage. Browsers grant it by their own rules, such as an installed PWA or site engagement. The product must show the user that the browser can delete offline data, and must check the saved files before service mode starts.
5. The spike does not run in a Tauri webview. The design keeps the service worker out of the Tauri App: the App bundles its shell, and the offline store uses IndexedDB, which the Tauri webviews provide. #4 checks this when it builds the Tauri App in the walking skeleton.
