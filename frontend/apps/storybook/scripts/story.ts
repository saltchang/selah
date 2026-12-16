import type { Locator, Page } from "@playwright/test";

// Chromium sends real pointer events when the page under its mouse changes. React Aria Components then end the hover
// that a play function set, so the story does not see real pointer events.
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

const IGNORE_REAL_POINTER = `
  for (const type of ["pointerover", "pointerout", "pointerenter", "pointerleave", "pointermove", "mouseover",
    "mouseout", "mousemove"])
    window.addEventListener(type, (event) => { if (event.isTrusted) event.stopImmediatePropagation(); }, true);
`;

// Opens one story of storybook-static/ and waits until its play function and fonts are done, so a screenshot shows
// the state the play function sets, such as hover or focus.
export const openStory = async (page: Page, id: string): Promise<Locator> => {
  // The transition that moves the SelectionIndicator of Tabs makes its edges differ by one color level between runs.
  // Tabs runs that transition only with motion-safe.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(IGNORE_REAL_POINTER + KEEP_PLAY_ERROR);
  await page.goto(`/iframe.html?id=${id}&viewMode=story`);
  await page.waitForFunction(
    'window.__STORYBOOK_PREVIEW__?.currentRender?.phase === "finished"',
    undefined,
    { timeout: 10_000 },
  );
  const playError: unknown = await page.evaluate("window.__PLAY_ERROR__");
  if (typeof playError === "string")
    throw new Error(`the play function of ${id} failed: ${playError}`);
  await page.evaluate(async () => document.fonts.ready);
  return page.locator("#storybook-root");
};
