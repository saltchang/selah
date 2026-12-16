import type { Locator, Page } from "@playwright/test";

declare global {
  interface Window {
    __STORYBOOK_PREVIEW__?: { currentRender?: { phase?: string } };
  }
}

// Storybook reports an exception in a play function as an event and still renders the story, so the script keeps
// the message for openStory to fail with.
const KEEP_PLAY_ERROR = `
  let channel;
  Object.defineProperty(window, "__STORYBOOK_ADDONS_CHANNEL__", {
    configurable: true,
    get: () => channel,
    set: (next) => {
      channel = next;
      next.on("playFunctionThrewException", (error) => { window.__PLAY_ERROR__ = String(error?.message ?? error); });
    },
  });
`;

// With partial raster, Chromium draws the anti-aliased edge of a rounded outline one color step off in about half of
// the runs, so a focused Link chip gave two screenshots for one commit.
export const chromiumArgs: readonly string[] = ["--disable-partial-raster"];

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

// Opens one story of storybook-static/ and waits for its play function and fonts, so a screenshot shows the story in
// the state its play function leaves. React Aria Components renders an open overlay, such as a dialog or a toast,
// outside #storybook-root, so a story with one is shown as the whole page.
export const openStory = async (
  page: Page,
  id: string,
): Promise<Locator | Page> => {
  await page.addInitScript(stillPage);
  await page.addInitScript(KEEP_PLAY_ERROR);
  await page.goto(`/iframe.html?id=${id}&viewMode=story`);
  const root = page.locator("#storybook-root");
  // React Aria Components puts a hidden <template> first in a component with a collection, such as Select.
  await root.locator("> :not(template)").first().waitFor({ timeout: 10_000 });
  await page.waitForFunction(
    () => window.__STORYBOOK_PREVIEW__?.currentRender?.phase === "finished",
    undefined,
    { timeout: 10_000 },
  );
  const playError: unknown = await page.evaluate("window.__PLAY_ERROR__");
  if (typeof playError === "string")
    throw new Error(`the play function of ${id} failed: ${playError}`);
  await page.evaluate(async () => document.fonts.ready);
  const overlays = await page
    .locator(
      ":is([role=dialog], [role=alertdialog], [role=menu], [role=region]):not(#storybook-root *)",
    )
    .count();
  return overlays > 0 ? page : root;
};
