import { expect, test, type Route } from "@playwright/test";
import { scorePages, uploadScore } from "./fields";
import { createVersion, showsPage, startButton, type WithPage } from "./score";

test("shows the next page of a saved score within 100 ms", async ({
  page,
}: WithPage) => {
  const { id } = await createVersion(page, `E2E service speed ${Date.now()}`);
  const count = 6;
  await uploadScore(page, id, "staff", scorePages(count));
  await page.goto(`/versions/${id}/score`);
  await startButton(page).click();
  await showsPage(page, 1, count);
  // Service mode reads the saved copy after this, so the turns use no network.
  await page.reload();
  await showsPage(page, 1, count);
  await page.route("**/api/**", (route: Readonly<Pick<Route, "abort">>) =>
    route.abort(),
  );

  const times: number[] = [];
  for (let shown = 2; shown <= count; shown++) {
    // The member reads a page before the next turn, and the reader draws the next page meanwhile.
    await expect(
      page.locator(`canvas[aria-label="第 ${shown} 頁"]`),
    ).toBeAttached();
    const turned = page.evaluate(async (label) => {
      const frame = () =>
        new Promise<number>((resolve) => requestAnimationFrame(resolve));
      const isShown = () => {
        const box = document
          .querySelector(
            `[role=tabpanel]:not([inert]) canvas[aria-label="${label}"]`,
          )
          ?.getBoundingClientRect();
        return box !== undefined && box.left >= 0 && box.right <= innerWidth;
      };
      const pressed = await new Promise<number>((resolve) => {
        addEventListener(
          "keydown",
          ({ timeStamp }: Readonly<{ timeStamp: number }>) =>
            resolve(timeStamp),
          { capture: true, once: true },
        );
      });
      do await frame();
      while (!isShown());
      // The next frame starts after the browser painted the one with the page.
      await frame();
      return performance.now() - pressed;
    }, `第 ${shown} 頁`);
    // The listener is on the page once a later evaluation runs.
    await page.evaluate(() => null);
    await page.keyboard.press("PageDown");
    times.push(Math.round(await turned));
  }
  test.info().annotations.push({
    type: "ms per turn",
    description: times.join(", "),
  });
  expect(
    Math.max(...times),
    `ms per turn: ${times.join(", ")}`,
  ).toBeLessThanOrEqual(100);
});

test("opens service mode of a saved work offline within 2 seconds", async ({
  page,
}: WithPage) => {
  const { id } = await createVersion(page, `E2E offline speed ${Date.now()}`);
  await uploadScore(page, id, "staff", scorePages(3));
  await page.goto(`/versions/${id}/score`);
  await startButton(page).click();
  await showsPage(page, 1);
  // The service worker answers from the first load after it is ready.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await showsPage(page, 1);
  await page.context().setOffline(true);

  const opened = Date.now();
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByRole("img", { name: "第 1 頁" })).toBeVisible();
  expect(Date.now() - opened).toBeLessThanOrEqual(2000);
});
