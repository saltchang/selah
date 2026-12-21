import { defineConfig } from "@playwright/test";
import { chromiumArgs } from "./scripts/story.ts";

const ORIGIN = "http://127.0.0.1:6007";
const env = (name: string, fallback: string): string =>
  process.env[name] ?? fallback;
const output = env("VISUAL_OUTPUT", "test-results/run");

// Run by scripts/visual.ts, which picks the stories, the Storybook build to serve and the folder of the expected
// screenshots: docs/architecture/conventions/git.md#ci-的檢查
export default defineConfig({
  testDir: "visual",
  outputDir: output,
  snapshotPathTemplate: `${env("VISUAL_SNAPSHOTS", "test-results/expected")}/{arg}{ext}`,
  fullyParallel: true,
  forbidOnly: true,
  // A story without an expected screenshot passes and writes one, so a run on the base writes its screenshots.
  updateSnapshots: "missing",
  reporter: [
    ["list"],
    ["json", { outputFile: `${output}/report.json` }],
    ...(process.env["CI"] === undefined ? [] : [["github"] as const]),
  ],
  // A change of one pixel in one color channel fails the comparison.
  expect: { toHaveScreenshot: { threshold: 0, maxDiffPixels: 0 } },
  use: {
    baseURL: ORIGIN,
    browserName: "chromium",
    launchOptions: { args: [...chromiumArgs] },
  },
  webServer: {
    // Playwright kills the server, so Vite's lock file stays, and in a container a new process can reuse its PID.
    command: `vite preview --bypass-lock --outDir ${env("VISUAL_STATIC", "storybook-static")} --host 127.0.0.1 --port 6007 --strictPort`,
    url: `${ORIGIN}/iframe.html`,
    reuseExistingServer: false,
  },
});
