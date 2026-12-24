import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test("opens the web client under the CSP without console errors", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", ({ message }: Readonly<Error>) => errors.push(message));

  await page.goto("/");

  await expect(
    page.getByRole("heading", { level: 1, name: "首頁" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "最近開過的版本" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(a11y.violations).toEqual([]);
});
