import { defineConfig } from "@playwright/test";
import { chromiumArgs } from "./scripts/story.ts";

const ORIGIN = "http://127.0.0.1:6007";

// Run by scripts/visual.ts, which picks the stories. Only CI writes the baselines: docs/architecture/decisions.md#測試
export default defineConfig({
  testDir: "visual",
  snapshotPathTemplate: "{testDir}/baselines/{arg}{ext}",
  fullyParallel: true,
  forbidOnly: true,
  // A story without a baseline passes in Playwright and writes one; scripts/visual.ts fails it and moves the file.
  updateSnapshots: "missing",
  reporter: process.env["CI"] === undefined ? "list" : [["list"], ["github"]],
  // A change of one pixel in one color channel fails the comparison.
  expect: { toHaveScreenshot: { threshold: 0, maxDiffPixels: 0 } },
  use: {
    baseURL: ORIGIN,
    browserName: "chromium",
    launchOptions: { args: [...chromiumArgs] },
  },
  webServer: {
    command:
      "vite preview --outDir storybook-static --host 127.0.0.1 --port 6007 --strictPort",
    url: `${ORIGIN}/iframe.html`,
    reuseExistingServer: false,
  },
});
