import type { Locator, Page } from "@playwright/test";

// Opens one story of storybook-static/ and waits for its play function and fonts, so a screenshot shows the story in
// the state its play function leaves. React Aria Components renders an open overlay, such as a dialog or a toast,
// outside #storybook-root, so a story with one is shown as the whole page.
export const openStory = async (
  page: Page,
  id: string,
): Promise<Locator | Page> => {
  await page.goto(`/iframe.html?id=${id}&viewMode=story`);
  const root = page.locator("#storybook-root");
  await root.locator("> *").first().waitFor({ timeout: 10_000 });
  await page.waitForFunction(
    () =>
      Reflect.get(
        Object(
          Reflect.get(
            Object(Reflect.get(window, "__STORYBOOK_PREVIEW__")),
            "currentRender",
          ),
        ),
        "phase",
      ) === "finished",
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(async () => document.fonts.ready);
  const overlays = await page
    .locator(
      ":is([role=dialog], [role=alertdialog], [role=menu], [role=region]):not(#storybook-root *)",
    )
    .count();
  return overlays > 0 ? page : root;
};
