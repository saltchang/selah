import type { Locator, Page } from "@playwright/test";

// Opens one story of storybook-static/ and waits for its fonts, so a screenshot shows the story as it renders.
export const openStory = async (page: Page, id: string): Promise<Locator> => {
  await page.goto(`/iframe.html?id=${id}&viewMode=story`);
  const root = page.locator("#storybook-root");
  await root.locator("> :visible").first().waitFor({ timeout: 10_000 });
  await page.evaluate(async () => document.fonts.ready);
  return root;
};
