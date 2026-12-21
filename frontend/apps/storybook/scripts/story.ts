import type { Locator, Page } from "@playwright/test";
import type { Theme } from "./screens.ts";

type Size = Readonly<{ width: number; height: number }>;
type Styles = Readonly<{ width: string; height: string }>;
type Preview = Readonly<{
  currentRender?: Readonly<{
    phase?: string;
    // .storybook/preview.tsx sets the viewport options of every story.
    story?: Readonly<{
      storyGlobals: Readonly<{ viewport?: Readonly<{ value: string }> }>;
      parameters: Readonly<{
        viewport: Readonly<{
          options: Readonly<Record<string, Readonly<{ styles: Styles }>>>;
        }>;
      }>;
    }>;
  }>;
}>;

declare global {
  interface Window {
    __STORYBOOK_PREVIEW__?: Preview;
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

/** The size of the viewport that the globals of the story on a page pick, such as `w639` in .storybook/preview.tsx. */
export const storyViewport = (
  preview: Preview | undefined = window.__STORYBOOK_PREVIEW__,
): Size | null => {
  const story = preview?.currentRender?.story;
  const value = story?.storyGlobals.viewport?.value;
  const styles =
    value === undefined
      ? undefined
      : story?.parameters.viewport.options[value]?.styles;
  return styles === undefined
    ? null
    : {
        width: Number.parseInt(styles.width, 10),
        height: Number.parseInt(styles.height, 10),
      };
};

const render = async (
  page: Page,
  id: string,
  theme: Theme,
): Promise<Locator> => {
  await page.goto(
    `/iframe.html?id=${id}&viewMode=story&globals=theme:${theme}`,
  );
  const root = page.locator("#storybook-root");
  // React Aria Components puts a hidden <template> first in a component with a collection, such as Select.
  await root.locator("> :not(template)").first().waitFor({ timeout: 10_000 });
  await page.waitForFunction(
    () => window.__STORYBOOK_PREVIEW__?.currentRender?.phase === "finished",
    undefined,
    { timeout: 10_000 },
  );
  return root;
};

// Opens one story of storybook-static/ and waits for its play function and fonts, so a screenshot shows the story in
// the state its play function leaves. React Aria Components renders an open overlay, such as a dialog or a toast,
// outside #storybook-root, so a story with one is shown as the whole page.
export const openStory = async (
  page: Page,
  id: string,
  theme: Theme = "light",
): Promise<Locator | Page> => {
  await page.addInitScript(stillPage);
  await page.addInitScript(KEEP_PLAY_ERROR);
  // A story renders once at the default size to read its viewport, and again at that viewport's size.
  const first = await render(page, id, theme);
  // Playwright sends the function to the page, where it reads the page's own preview.
  const size = await page.evaluate(storyViewport, undefined);
  if (size !== null) await page.setViewportSize(size);
  const root = size === null ? first : await render(page, id, theme);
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
