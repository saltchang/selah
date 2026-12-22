import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { isPage } from "../scripts/screens.ts";
import { openLocale, showStory } from "../scripts/story.ts";

type Entry = Readonly<{ id: string; type: string; tags: readonly string[] }>;

const index: Readonly<{ entries: Readonly<Record<string, Entry>> }> =
  JSON.parse(readFileSync("storybook-static/index.json", "utf8"));
const stories = Object.values(index.entries).filter(
  ({ id, type, tags }: Entry) =>
    type === "story" && tags.includes("test") && !isPage(id),
);
const components = Map.groupBy(stories, ({ id }) => id.split("--")[0] ?? id);

// The text that a story shows and the text that it gives a screen reader.
const readText = () => {
  const named = Array.from(
    document.body.querySelectorAll("*"),
    (element: Readonly<Pick<Element, "getAttribute">>) =>
      [
        ...["aria-label", "aria-valuetext", "placeholder", "alt"].map((name) =>
          element.getAttribute(name),
        ),
        element instanceof HTMLInputElement ? element.value : null,
      ].filter(Boolean),
  );
  return [document.body.innerText, ...named.flat()].join("\n");
};

const textsIn = async (
  page: Page,
  ids: readonly string[],
  locale: string,
): Promise<ReadonlyMap<string, string>> => {
  if (ids[0] !== undefined) await openLocale(page, ids[0], locale);
  const texts = new Map<string, string>();
  for (const id of ids) {
    await showStory(page, id);
    texts.set(id, await page.evaluate(readText));
  }
  return texts;
};

components.forEach((entries: readonly Entry[], component) =>
  test(`${component} shows its sample text in Chinese and in English`, async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    test.setTimeout(120_000);
    const ids = entries.map(({ id }) => id);
    const chinese = await textsIn(page, ids, "zh-Hant-TW");
    const english = await textsIn(page, ids, "en");
    const unchanged = entries
      .filter(({ tags }) => !tags.includes("untranslated"))
      .map(({ id }) => id)
      .filter((id) => chinese.get(id) === english.get(id));
    expect(
      unchanged,
      "the stories without the tag untranslated whose text is the same in both languages",
    ).toEqual([]);
  }),
);

const pickLanguage = async (page: Page, language: string): Promise<void> => {
  await page
    .getByRole("button", { name: /^Language of the sample text/u })
    .click();
  await page.getByRole("option", { name: language }).click();
};

test("the toolbar switches the sample text of a story and keeps the theme", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await page.goto("/?path=/story/alertdialog--default&globals=theme:dark");
  const preview = page.frameLocator("#storybook-preview-iframe");
  await expect(preview.getByText("發布這個版本？")).toBeVisible();
  await pickLanguage(page, "English");
  await expect(preview.getByText("Publish the version?")).toBeVisible();
  await expect(preview.locator("html")).toHaveAttribute("lang", "en");
  await expect(preview.locator('meta[name="color-scheme"]')).toHaveAttribute(
    "content",
    "dark",
  );
  await pickLanguage(page, "正體中文");
  await expect(preview.getByText("發布這個版本？")).toBeVisible();
});

test("the Board opens its component stories in the language of the toolbar", async ({
  page,
}: {
  readonly page: Page;
}) => {
  test.slow();
  await page.goto("/?path=/story/board--default");
  const board = page.frameLocator("#storybook-preview-iframe");
  // A frame of a component loads its story only at a zoom that shows its text.
  await board.getByRole("button", { name: /^\d+%$/u }).click();
  await board.getByRole("menuitemradio", { name: "100%", exact: true }).click();
  const frame = board.locator('[data-story="activitylist--default"]').first();
  await expect(frame).toBeAttached({ timeout: 20_000 });
  const story = frame.frameLocator("iframe");
  // The frame must be on the screen, and a page that loads above it pushes it down.
  const expectText = async (text: string): Promise<void> =>
    expect(async () => {
      const box = await frame.boundingBox();
      if (box === null) throw new Error("the frame of the story has no box");
      await page.mouse.move(700, 400);
      await page.mouse.wheel(box.x - 500, box.y - 200);
      await expect(story.getByText(text)).toBeVisible({ timeout: 10_000 });
    }).toPass();
  await expectText("昨天");
  await pickLanguage(page, "English");
  await expectText("Yesterday");
});
