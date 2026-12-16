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

// A transition, such as the one that moves the SelectionIndicator of Tabs, makes the edges of an element differ by one
// color level between runs, even after it ends. The script turns transitions off before the story renders.
const NO_TRANSITION = `
  const noTransition = () => {
    const style = document.createElement("style");
    style.textContent = "*, ::before, ::after { transition: none !important; }";
    document.documentElement.append(style);
  };
  if (document.documentElement) noTransition();
  else new MutationObserver((_, observer) => { observer.disconnect(); noTransition(); }).observe(document, { childList: true });
`;

// Opens one story of storybook-static/ and waits until its play function and fonts are done, so a screenshot shows
// the state the play function sets, such as hover or focus. React Aria Components renders an open overlay, such as a
// dialog or a toast, outside #storybook-root, so a story with one is shown as the whole page.
export const openStory = async (
  page: Page,
  id: string,
): Promise<Locator | Page> => {
  await page.addInitScript(
    IGNORE_REAL_POINTER + KEEP_PLAY_ERROR + NO_TRANSITION,
  );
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
  const overlays = await page
    .locator(
      ":is([role=dialog], [role=alertdialog], [role=menu], [role=region]):not(#storybook-root *)",
    )
    .count();
  return overlays > 0 ? page : page.locator("#storybook-root");
};
