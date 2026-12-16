import type { Locator, Page } from "@playwright/test";

type Preview = Readonly<{
  __STORYBOOK_PREVIEW__?: { currentRender?: { phase?: string } };
}>;

// Chromium keeps the mouse at the page's top-left corner. When Storybook hides its loading overlay after a play
// function hovers an element, the overlay leaves the mouse and Chromium sends real pointer events that end the hover.
// Without the overlay, the body stays under the mouse. Without transitions, a state shows its final colors at once;
// Playwright's own stop of animations still leaves a color one step off now and then.
const stillPage = () => {
  const hide = () =>
    document.head.append(
      Object.assign(document.createElement("style"), {
        textContent: `.sb-preparing-story, .sb-preparing-docs { display: none !important; }
          *, ::before, ::after { transition: none !important; animation: none !important; }`,
      }),
    );
  document.addEventListener("DOMContentLoaded", hide);
};

// Opens one story of storybook-static/, waits for its play function and fonts, so a screenshot shows the story's
// final state.
export const openStory = async (page: Page, id: string): Promise<Locator> => {
  await page.addInitScript(stillPage);
  await page.goto(`/iframe.html?id=${id}&viewMode=story`);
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
