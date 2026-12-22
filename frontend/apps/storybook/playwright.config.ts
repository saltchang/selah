import { defineConfig } from "@playwright/test";
import { chromiumArgs } from "./scripts/story.ts";

const LOCAL = "http://127.0.0.1:6007";
// The origin of a Storybook that already runs, such as the container of the Storybook image.
const running = process.env["STORYBOOK_ORIGIN"];
const env = (name: string, fallback: string): string =>
  process.env[name] ?? fallback;
const output = env("VISUAL_OUTPUT", "test-results/run");

// scripts/visual.ts runs the project visual and picks the stories, the Storybook build to serve and the folder of the
// expected screenshots: docs/architecture/conventions/git.md#ci-的檢查
// The project e2e tests the page stories and the Board of storybook-static/.
export default defineConfig({
  projects: [
    { name: "visual", testDir: "visual" },
    { name: "e2e", testDir: "e2e" },
  ],
  outputDir: output,
  snapshotPathTemplate: `${env("VISUAL_SNAPSHOTS", "test-results/expected")}/{arg}{ext}`,
  fullyParallel: true,
  forbidOnly: true,
  // By default Playwright uses half of the 4 cores of the CI runner, and ui-check has a limit of 10 minutes.
  ...(process.env["CI"] !== undefined && { workers: 4 }),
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
    baseURL: running ?? LOCAL,
    browserName: "chromium",
    launchOptions: { args: [...chromiumArgs] },
  },
  ...(running === undefined && {
    webServer: {
      // Playwright kills the server, so Vite's lock file stays, and in a container a new process can reuse its PID.
      command: `vite preview --bypass-lock --outDir ${env("VISUAL_STATIC", "storybook-static")} --host 127.0.0.1 --port 6007 --strictPort`,
      url: `${LOCAL}/iframe.html`,
      reuseExistingServer: false,
    },
  }),
});
