import type { Locator, Page } from "@playwright/test";

type Preview = Readonly<{
  __STORYBOOK_PREVIEW__?: { currentRender?: { phase?: string } };
}>;

// Opens one story of storybook-static/, waits for its play function and fonts, so a screenshot shows the story's
// final state. The mouse leaves the page first: when the page changes under a mouse inside it, Chromium sends real
// pointer events that end the hover a play function starts.
export const openStory = async (page: Page, id: string): Promise<Locator> => {
  await page.goto(`/iframe.html?id=${id}&viewMode=story`, {
    waitUntil: "commit",
  });
  await page.mouse.move(-1, -1);
  await page.waitForFunction(
    () =>
      (globalThis as Preview).__STORYBOOK_PREVIEW__?.currentRender?.phase ===
      "finished",
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(async () => document.fonts.ready);
  return page.locator("#storybook-root");
};
