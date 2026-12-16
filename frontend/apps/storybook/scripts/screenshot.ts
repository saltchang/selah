// Takes a screenshot of one story from the output of `storybook build`. A Vite preview server serves
// storybook-static/ on a free port only while the screenshot is taken. A request to another origin fails the
// screenshot, because the design system loads its fonts and assets from its own origin.
import { chromium } from "@playwright/test";
import { join } from "node:path";
import { preview } from "vite";

const STATIC_DIR = new URL("../storybook-static/", import.meta.url).pathname;

const [story, out = join(STATIC_DIR, "screenshots", `${story}.png`)] =
  process.argv.slice(2);
if (story === undefined) {
  console.error("usage: pnpm screenshot <story id> [output file]");
  process.exit(2);
}

const server = await preview({
  configFile: false,
  logLevel: "error",
  build: { outDir: STATIC_DIR },
  preview: { host: "127.0.0.1", port: 0, open: false },
});
const browser = await chromium.launch();
try {
  const origin = new URL(server.resolvedUrls?.local[0] ?? "").origin;
  const page = await browser.newPage();
  await page.goto(`${origin}/iframe.html?id=${story}&viewMode=story`);
  const root = page.locator("#storybook-root");
  await root.locator("> *").first().waitFor({ timeout: 10_000 });
  await page.evaluate(async () => document.fonts.ready);
  await root.screenshot({ path: out });
  console.log(out);
  const resources: readonly Readonly<{ name: string }>[] = JSON.parse(
    await page.evaluate(() =>
      JSON.stringify(performance.getEntriesByType("resource")),
    ),
  );
  const otherOrigins = resources
    .map(({ name }) => name)
    .filter((url) => new URL(url).origin !== origin);
  otherOrigins.forEach((url) =>
    console.error(`request to another origin: ${url}`),
  );
  process.exitCode = otherOrigins.length === 0 ? 0 : 1;
} finally {
  await browser.close();
  await server.close();
}
