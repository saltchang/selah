import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import tailwindcss from "@tailwindcss/vite";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tailwindcss()],
  test: {
    // With --changed, a change to these files runs every story: the design tokens reach every story through CSS,
    // which Vitest's module graph does not follow.
    forceRerunTriggers: [
      "**/packages/tokens/tokens/**",
      "**/packages/tokens/scripts/**",
      "**/apps/storybook/.storybook/**",
      "**/package.json",
      "**/vite.config.ts",
    ],
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["scripts/**/*.test.ts"] },
      },
      {
        extends: true,
        plugins: [
          storybookTest({
            configDir: new URL(".storybook", import.meta.url).pathname,
          }),
        ],
        test: {
          name: "storybook",
          // One story file at a time in one Chromium, so a run fits in 2 cores and 1.5 GB.
          fileParallelism: false,
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
