import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  build: { modulePreload: { polyfill: false } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.tsx", "scripts/**/*.test.ts"],
    retry: 0,
    coverage: {
      enabled: true,
      include: ["src/**"],
      exclude: ["src/**/*.test.tsx"],
      thresholds: { lines: 95 },
    },
  },
});
