import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test("opens the web client under the CSP without violations", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy|Trusted Type/i.test(message.text())) {
      violations.push(message.text());
    }
  });

  await page.goto("/");

  await expect(
    page.getByRole("heading", { level: 1, name: "selah" }),
  ).toBeVisible();
  expect(violations).toEqual([]);
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(a11y.violations).toEqual([]);
});
