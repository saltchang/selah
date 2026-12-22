import { expect, type Page, test } from "@playwright/test";
import { isPage, pageShots, type Theme, themes } from "../scripts/screens.ts";
import { openStory } from "../scripts/story.ts";

const stories: readonly string[] = JSON.parse(
  process.env["VISUAL_STORIES"] ?? "[]",
);

stories
  .filter((id) => !isPage(id))
  .forEach((id) =>
    test(id, async ({ page }: { readonly page: Page }) => {
      await expect(await openStory(page, id)).toHaveScreenshot(`${id}.png`);
    }),
  );

const shootPage = async (page: Page, id: string, theme: Theme) => {
  const story = await openStory(page, id, theme);
  for (const { name, width, height } of pageShots(id, theme)) {
    await page.setViewportSize({ width, height });
    await expect.soft(story).toHaveScreenshot(`${name}.png`);
  }
};

// scripts/visual.ts reads the story ID before the space.
stories.filter(isPage).forEach((id) =>
  themes.forEach((theme) =>
    test(`${id} ${theme}`, async ({ page }: { readonly page: Page }) => {
      test.slow();
      await shootPage(page, id, theme);
    }),
  ),
);
