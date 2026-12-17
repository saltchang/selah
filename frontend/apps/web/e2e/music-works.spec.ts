import { expect, test, type Page } from "@playwright/test";
import { choose } from "./fields";

// The database holds deploy/seed.sql: 5,000 music works, created in the order of their titles.
test("lists the first page of music works and loads the next page", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await page.goto("/");
  const works = page.getByRole("main").getByRole("listitem");

  await expect(works).toHaveCount(50);
  await expect(works.first()).toContainText("Music work 0001 · 4 個版本");

  await page.getByRole("button", { name: "載入更多" }).click();

  await expect(works).toHaveCount(100);
  await expect(works.last()).toContainText("Music work 0100 · 4 個版本");
});

test("shows the list page in English after the member picks English", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await page.goto("/");

  await choose(page, page, "語言", "English");

  await expect(
    page.getByRole("heading", { level: 1, name: "Music works" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
