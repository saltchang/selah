import { lingui } from "@lingui/vite-plugin";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import tailwindcss from "@tailwindcss/vite";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    tailwindcss(),
    // The page stories load the message catalogs of the client.
    lingui({ configPath: "../../packages/i18n/lingui.config.ts" }),
  ],
  test: {
    // With --changed, a change to these files runs every story: Vitest's module graph does not follow the CSS that
    // brings the design tokens and the components' styles to every story.
    forceRerunTriggers: [
      "**/packages/tokens/tokens/**",
      "**/packages/tokens/scripts/**",
      "**/packages/styles/src/**",
      "**/apps/storybook/.storybook/**",
      "**/package.json",
      "**/pnpm-lock.yaml",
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
        // Vitest sets NODE_ENV to test, and React Stately then renders every row of a Virtualizer. VIRT_ON keeps
        // the virtualization that the built Storybook and the client have.
        define: { "process.env.VIRT_ON": JSON.stringify("1") },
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
