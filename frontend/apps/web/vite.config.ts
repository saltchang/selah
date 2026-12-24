import { lingui } from "@lingui/vite-plugin";
import optimizeLocales from "@react-aria/optimize-locales-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { serviceWorker } from "./scripts/service-worker";

// The API server sends `<file>.gz` to a client that accepts gzip.
const precompress = (): Plugin => ({
  name: "precompress",
  apply: "build",
  closeBundle() {
    for (const name of readdirSync("dist/assets")) {
      const file = `dist/assets/${name}`;
      writeFileSync(`${file}.gz`, gzipSync(readFileSync(file)));
    }
  },
});

// PDF.js fetches its WebAssembly decoders from `wasmUrl` by their file names, so they are served at /pdfjs/ unhashed.
// The JBIG2 and JPEG 2000 decoders draw scanned scores; qcms converts ICC colors. PDF.js does not run PDF scripts here.
const pdfjsWasm = (): Plugin => ({
  name: "pdfjs-wasm",
  apply: "build",
  generateBundle() {
    const wasm = join(
      dirname(
        createRequire(import.meta.url).resolve("pdfjs-dist/package.json"),
      ),
      "wasm",
    );
    for (const name of ["jbig2.wasm", "openjpeg.wasm", "qcms_bg.wasm"])
      this.emitFile({
        type: "asset",
        fileName: `pdfjs/${name}`,
        source: readFileSync(join(wasm, name)),
      });
  },
});

// Writes dist/sw.js after the other plugins, with every built file but the .gz copies in the app shell.
// scripts/prerender.ts writes the sign-in pages after it, so the app shell leaves them out.
const appShell = (): Plugin => ({
  name: "app-shell",
  apply: "build",
  enforce: "post",
  closeBundle() {
    const files = readdirSync("dist", { recursive: true, encoding: "utf8" })
      .filter(
        (path) =>
          statSync(join("dist", path)).isFile() && !path.endsWith(".gz"),
      )
      .map((path) => `/${path}`)
      .filter((path) => path !== "/sw.js");
    writeFileSync(
      "dist/sw.js",
      serviceWorker(files, readFileSync("dist/index.html", "utf8")),
    );
  },
});

export default defineConfig({
  plugins: [
    // React Aria Components carries its strings, such as "Close" and "Selected", in every language; keep only those of selah's locales.
    optimizeLocales.vite({ locales: ["en-US", "zh-TW"] }),
    tailwindcss(),
    react(),
    lingui({
      configPath: "../../packages/i18n/lingui.config.ts",
      failOnMissing: true,
      failOnCompileError: true,
    }),
    precompress(),
    pdfjsWasm(),
    appShell(),
  ],
  build: {
    modulePreload: { polyfill: false },
    // The CSP allows fonts only from selah's origin, so Vite does not inline small fonts as data: URLs.
    assetsInlineLimit: 0,
    // Every page loads these modules, and one file compresses better than the many that the bundler splits them into.
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: "initial", tags: ["$initial"] }] },
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/ui/testScreen.ts"],
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
    retry: 0,
    coverage: {
      enabled: true,
      include: ["src/**", "scripts/**"],
      thresholds: { lines: 95 },
    },
  },
});
