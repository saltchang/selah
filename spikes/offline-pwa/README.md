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

## WebKit

Issue #12 runs the spike in WebKit, the engine of Safari on iPadOS and iOS. On this tag, `run.sh` runs the test in headless Chromium and WebKit with Playwright 1.65.2, because Playwright 1.49.1 has no WebKit build for Debian 13. The test opens a persistent profile, as the browser of a member does. A second test stores a `Blob` and an `ArrayBuffer` in IndexedDB in an ephemeral context, the kind of context that private browsing uses.

WebKit needs about 40 system libraries, such as GTK 4, GStreamer and ICU. Install them with `npx playwright install-deps webkit`, which runs `apt-get install` as root. On a host where that is not an option, run `webkit-without-root.sh` first. It unpacks the Debian packages into `.run/webkit-libs` without root, and `run.sh` then starts WebKit with them:

```sh
spikes/offline-pwa/webkit-without-root.sh
spikes/offline-pwa/run.sh
```

Observed on 2026-12-08 with Playwright 1.65.2, its headless Chromium 159 and WebKit 27.2, on Debian 13 with the libraries from `webkit-without-root.sh`:

```text
Running 4 tests using 1 worker
[page] saved 20 files in 899 ms
offline: 20 files, 62923040 bytes, application/pdf, read in 24 ms
persistent storage: false
[page] Failed to load resource: net::ERR_INTERNET_DISCONNECTED
  ✓  1 [chromium] › tests/offline.spec.ts:7:1 › the app shell and the saved scores work offline (2.4s)
ephemeral context: Blob stored; ArrayBuffer stored
  ✓  2 [chromium] › tests/offline.spec.ts:38:1 › an ephemeral context, like private browsing, stores a Blob in IndexedDB (378ms)
[page] saved 20 files in 487 ms
offline: 20 files, 62923040 bytes, application/pdf, read in 44 ms
persistent storage: false
[page] Failed to load resource: WebKit encountered an internal error
  ✓  3 [webkit] › tests/offline.spec.ts:7:1 › the app shell and the saved scores work offline (4.0s)
ephemeral context: Blob UnknownError: Error preparing Blob/File data to be stored in object store; ArrayBuffer stored
  ✓  4 [webkit] › tests/offline.spec.ts:38:1 › an ephemeral context, like private browsing, stores a Blob in IndexedDB (583ms)
  4 passed (11.0s)
```

Findings:

1. In WebKit, the service worker serves the app shell offline, and IndexedDB keeps the 20 `Blob` files (63 MB) with their `application/pdf` type. Saving took 487 ms and reading took 44 ms.
2. WebKit does not store a `Blob` in IndexedDB in an ephemeral context: `put` fails with `UnknownError`. An `ArrayBuffer` of the same file is stored. Safari's private browsing uses such a context, so the offline store fails there unless it stores the bytes as an `ArrayBuffer`.
3. A score file that the app did not save is not available offline in WebKit either.
4. Headless WebKit did not grant persistent storage, as headless Chromium did not.
5. Headless WebKit on Linux is not Safari on iPadOS or iOS. It does not show the 7-day deletion of website data in Safari, or the storage quota of a real device.

## PDF.js and the CSP

Issue #12 checks that PDF.js 6 renders scanned scores under the `Content-Security-Policy` of `docs/architecture/security.md`. PDF.js decodes JBIG2 and JPEG 2000 images with WebAssembly (`jbig2.wasm` and `openjpeg.wasm`). When the CSP blocks WebAssembly, it loads a JavaScript build of the same decoders (`*_nowasm_fallback.js`).

| Path | Contents |
| --- | --- |
| `make-score-pdf.py` | Writes `public/scores/jbig2-jpx.pdf`: one page with a JBIG2 image (a staff with note heads, MMR coded) and a JPEG 2000 image (a color gradient). Both images are drawn by the script. |
| `score.html`, `src/score.ts` | Renders the page with `pdfjs-dist` 6 to a canvas, and counts the black pixels of the JBIG2 image and the colored pixels of the JPEG 2000 image. |
| `vite.config.ts` | `vite preview` sends the CSP on every response, without `upgrade-insecure-requests` (see finding 3). |
| `tests/pdf-csp.spec.ts` | Opens the page under three CSPs, records which decoder files PDF.js fetched, and checks the pixel counts. |

`run.sh` runs these tests with the others. `npm run scores` needs [uv](https://docs.astral.sh/uv/), which runs `make-score-pdf.py` with Pillow.

Observed on 2026-12-08 with pdfjs-dist 6.5.438, Pillow 13.0.0, Playwright 1.65.2, its headless Chromium 159 and WebKit 27.2:

```text
jbig2-jpx.pdf: 1867 bytes, JBIG2 296 bytes, JPEG 2000 695 bytes
chromium, the CSP of security.md: rendered in 448 ms; JBIG2 black pixels 6899; JPEG 2000 colored pixels 33485
chromium, the CSP of security.md: decoders fetched: jbig2.wasm, openjpeg.wasm
chromium, the CSP without upgrade-insecure-requests: rendered in 419 ms; JBIG2 black pixels 6899; JPEG 2000 colored pixels 33485
chromium, the CSP without upgrade-insecure-requests: decoders fetched: jbig2.wasm, openjpeg.wasm
chromium, the CSP without upgrade-insecure-requests and 'wasm-unsafe-eval': rendered in 697 ms; JBIG2 black pixels 6899; JPEG 2000 colored pixels 33485
chromium, the CSP without upgrade-insecure-requests and 'wasm-unsafe-eval': decoders fetched: jbig2.wasm, jbig2_nowasm_fallback.js, openjpeg.wasm, openjpeg_nowasm_fallback.js
chromium, the CSP without upgrade-insecure-requests and 'wasm-unsafe-eval': [console] Warning: #getWasmInstance: CompileError: WebAssembly.instantiate(): Compiling or instantiating WebAssembly module violates the following Content Security policy directive because 'unsafe-eval' is not
webkit, the CSP of security.md: failed: https://127.0.0.1:4173/assets/score-M_Xif30v.js TLS support is not available
webkit, the CSP without upgrade-insecure-requests: rendered in 680 ms; JBIG2 black pixels 6857; JPEG 2000 colored pixels 33485
webkit, the CSP without upgrade-insecure-requests: decoders fetched: jbig2.wasm, openjpeg.wasm
webkit, the CSP without upgrade-insecure-requests and 'wasm-unsafe-eval': rendered in 1078 ms; JBIG2 black pixels 6857; JPEG 2000 colored pixels 33485
webkit, the CSP without upgrade-insecure-requests and 'wasm-unsafe-eval': decoders fetched: jbig2.wasm, jbig2_nowasm_fallback.js, openjpeg.wasm, openjpeg_nowasm_fallback.js
webkit, the CSP without upgrade-insecure-requests and 'wasm-unsafe-eval': [console] Warning: #getWasmInstance: CompileError: Refused to create a WebAssembly object because 'unsafe-eval' or 'wasm-unsafe-eval' is not an allowed source of script in the following Content Security Policy
  10 passed (18.2s)
```

Findings:

1. Under the CSP, PDF.js decodes both images with WebAssembly in Chromium and WebKit. The CSP blocks no request and logs no violation. The worker script gets the CSP from its own response, so the `script-src` of the API server's header covers the worker too.
2. Without `'wasm-unsafe-eval'`, the browser refuses to compile the decoders, and PDF.js renders the same pixels with the JavaScript build. Rendering took 50% to 60% longer on this one-page file. The JavaScript build adds two requests and logs a warning for each decoder.
3. WebKit applies `upgrade-insecure-requests` to `http://127.0.0.1`: it requests every script over https, which a plain-http server does not serve, so the page does not start. Chromium does not upgrade requests to `127.0.0.1`. Over https the directive changes nothing, because `'self'` on an https page already excludes http URLs, and HSTS upgrades navigations.
