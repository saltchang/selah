import { lingui } from "@lingui/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    lingui({
      configPath: "../../packages/i18n/lingui.config.ts",
      failOnMissing: true,
      failOnCompileError: true,
    }),
  ],
  // The web client's screens resolve these packages from frontend/apps/web, where pnpm can install another copy of
  // the same version; one copy keeps one React, one QueryClient context and one Lingui context.
  resolve: {
    dedupe: [
      "react",
      "react-dom",
      "@tanstack/react-query",
      "@lingui/core",
      "@lingui/react",
    ],
  },
  // Tauri prints its own messages next to Vite's.
  clearScreen: false,
  build: {
    modulePreload: { polyfill: false },
    // The CSP allows fonts only from the App's origin, so Vite does not inline small fonts as data: URLs.
    assetsInlineLimit: 0,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["../web/src/ui/testScreen.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    retry: 0,
    coverage: {
      enabled: true,
      include: ["src/**"],
      thresholds: { lines: 95 },
    },
  },
});
