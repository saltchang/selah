import { expect, test } from "@playwright/test";

test("the app shell and the saved scores work offline", async ({ page, context }) => {
  page.on("console", (m) => console.log(`[page] ${m.text()}`));
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await page.getByRole("button", { name: "Download the playlist for offline use" }).click();
  await expect(page.locator("#saved")).toContainText("20 files, 62923040 bytes", { timeout: 30_000 });

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#shell")).toHaveText("selah");
  await expect(page.locator("#network")).toHaveText("offline: editing is not available");
  await expect(page.locator("#saved")).toContainText("20 files, 62923040 bytes");
  await expect(page.locator("#saved")).toContainText("application/pdf");
  console.log(`offline: ${await page.locator("#saved").textContent()}`);
  console.log(`${await page.locator("#persisted").textContent()}`);

  const scoreOffline = await page.evaluate(() => fetch("/scores/sample.pdf").then(() => "fetched", () => "failed"));
  expect(scoreOffline).toBe("failed");
});
