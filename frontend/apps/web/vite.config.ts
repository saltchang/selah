import { lingui } from "@lingui/vite-plugin";
import react from "@vitejs/plugin-react";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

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

export default defineConfig({
  plugins: [
    react(),
    lingui({
      configPath: "../../packages/i18n/lingui.config.ts",
      failOnMissing: true,
      failOnCompileError: true,
    }),
    precompress(),
  ],
  build: { modulePreload: { polyfill: false } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
    retry: 0,
    coverage: {
      enabled: true,
      include: ["src/**", "scripts/**"],
      thresholds: { lines: 95 },
    },
  },
});
