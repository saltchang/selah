import { expect, type Page, test } from "@playwright/test";
import { openStory } from "../scripts/story.ts";

const stories: readonly string[] = JSON.parse(
  process.env["VISUAL_STORIES"] ?? "[]",
);

stories.forEach((id) =>
  test(id, async ({ page }: { readonly page: Page }) => {
    await expect(await openStory(page, id)).toHaveScreenshot(`${id}.png`);
  }),
);
