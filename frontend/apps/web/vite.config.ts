import { lingui } from "@lingui/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    react(),
    lingui({
      configPath: "../../packages/i18n/lingui.config.ts",
      failOnMissing: true,
      failOnCompileError: true,
    }),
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
