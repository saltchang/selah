import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { isPage } from "../scripts/screens.ts";
import { openStory } from "../scripts/story.ts";

const NARROWEST = 320;
const WIDEST = 2560;
const STEP = 16;
const WIDTHS = Array.from(
  { length: (WIDEST - NARROWEST) / STEP + 1 },
  (_, index) => NARROWEST + index * STEP,
);
const index: Readonly<{ entries: Readonly<Record<string, unknown>> }> =
  JSON.parse(readFileSync("storybook-static/index.json", "utf8"));
const PAGES = Object.keys(index.entries).filter(isPage);

// Waits for a frame at the new width, so the page has run its media query listeners.
const scrollWidth = async (page: Page): Promise<number> =>
  page.evaluate(
    async () =>
      new Promise<number>((resolve) => {
        requestAnimationFrame(() =>
          resolve(document.documentElement.scrollWidth),
        );
      }),
  );

const overflowingWidths = async (
  page: Page,
  widths: readonly number[],
): Promise<readonly number[]> => {
  const overflowing: number[] = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    if ((await scrollWidth(page)) > width) overflowing.push(width);
  }
  return overflowing;
};

PAGES.forEach((id) =>
  test(`${id} fits every width from 320 px to 2560 px`, async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    await openStory(page, id);
    expect(
      await overflowingWidths(page, WIDTHS),
      `the widths in px where ${id} scrolls sideways`,
    ).toEqual([]);
  }),
);

test("an element 400 px wide makes a page overflow at 320 px", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await openStory(page, "pages-signin--provider-failed");
  await page.evaluate(() => {
    const wide = document.createElement("div");
    // Chromium leaves an element without a height out of scrollWidth.
    wide.style.cssText = "width: 400px; height: 1px";
    document.querySelector("main")?.append(wide);
  });
  expect(await overflowingWidths(page, [NARROWEST, 800])).toEqual([NARROWEST]);
});
