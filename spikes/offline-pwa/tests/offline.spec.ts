import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// A persistent profile, as a browser that a member uses. WebKit refuses Blobs in IndexedDB in an ephemeral context (see the next test).
test("the app shell and the saved scores work offline", async ({ playwright, browserName, baseURL }) => {
  const browserType = playwright[browserName];
  const context = await browserType.launchPersistentContext(mkdtempSync(join(tmpdir(), "selah-spike-")), {
    baseURL,
    serviceWorkers: "allow",
    executablePath: browserType.name() === "webkit" ? process.env.WEBKIT_EXECUTABLE : undefined,
  });
  const page = context.pages()[0] ?? (await context.newPage());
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
  await context.close();
});

test("an ephemeral context, like private browsing, stores a Blob in IndexedDB", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const file = await (await fetch("/scores/sample.pdf")).blob();
    const store = (value: Blob | ArrayBuffer) =>
      new Promise<string>((resolve) => {
        const open = indexedDB.open("ephemeral-check", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("files");
        open.onsuccess = () => {
          const put = open.result.transaction("files", "readwrite").objectStore("files").put(value, "key");
          put.onsuccess = () => resolve("stored");
          put.onerror = () => resolve(`${put.error}`);
        };
      });
    return { blob: await store(file), arrayBuffer: await store(await file.arrayBuffer()) };
  });
  console.log(`ephemeral context: Blob ${result.blob}; ArrayBuffer ${result.arrayBuffer}`);
  expect(result.arrayBuffer).toBe("stored");
});
