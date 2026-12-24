import { expect, test, type Page } from "@playwright/test";

test("moves the focus to the heading of the next screen, without an animation when the device reduces motion", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/no-such-page");

  await expect(
    page.getByRole("heading", { level: 1, name: "找不到頁面" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "回首頁" }).click();

  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "首頁" }),
  ).toBeFocused();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("returns to the scroll position of the previous screen on back", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await page.setViewportSize({ width: 800, height: 400 });
  await page.goto("/search");
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(50);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);

  await page.goto("/no-such-page");
  await expect(
    page.getByRole("heading", { level: 1, name: "找不到頁面" }),
  ).toBeVisible();
  await page.goBack();

  await expect(
    page.getByRole("heading", { level: 1, name: "搜尋" }),
  ).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);
});

test("shows the screen with its defaults at a URL whose search parameters it does not know", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await page.goto("/search?page=-1&sort=%ZZ");

  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(50);
  await expect(
    page.getByRole("main").getByRole("listitem").first(),
  ).toContainText("Music work 0001");
});
