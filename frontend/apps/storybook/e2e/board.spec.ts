import {
  type APIRequestContext,
  expect,
  type Page,
  type Route,
  test,
} from "@playwright/test";
import { screens } from "../scripts/screens.ts";
import { routeStories } from "../src/pages/routes.ts";

type Context = { readonly page: Page };
type Index = Readonly<{
  entries: Readonly<
    Record<string, Readonly<{ id: string; tags: readonly string[] }>>
  >;
}>;
const HOME = routeStories["/"];
const LIST = "gridlist--default";

const frameOf = (page: Page, id: string) =>
  page.locator(`[data-story="${id}"]`).first();

const storyIn = (page: Page, id: string) =>
  frameOf(page, id).frameLocator("iframe").locator("#storybook-root");

const openBoard = async (page: Page): Promise<void> => {
  await page.goto("/iframe.html?id=board--default&viewMode=story");
  await page.getByRole("group", { name: "畫布" }).waitFor();
};

const setZoom = async (page: Page, percent: string): Promise<void> => {
  await page.getByRole("button", { name: /^\d+%$/u }).click();
  await page.getByRole("menuitemradio", { name: percent, exact: true }).click();
};

const panTo = async (page: Page, id: string): Promise<void> => {
  const box = await frameOf(page, id).boundingBox();
  if (box === null) throw new Error(`the frame of ${id} has no box`);
  await page.mouse.move(200, 200);
  await page.mouse.wheel(box.x - 20, box.y - 100);
};

// A frame loads a whole Storybook preview, and the first screen of the Board shows about 12 of them.
test.slow();

test("shows every page on the six screens and every component story", async ({
  page,
  request,
}: Context & { readonly request: Pick<APIRequestContext, "get"> }) => {
  await openBoard(page);
  const index: Index = await (await request.get("/index.json")).json();
  const stories = Object.values(index.entries)
    .filter(({ tags }) => tags.includes("test") && tags.includes("dev"))
    .map(({ id }) => id);
  const shown = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll<HTMLElement>("[data-story]"),
      ({ dataset }: Readonly<{ dataset: Readonly<DOMStringMap> }>) =>
        dataset["story"],
    ),
  );
  expect(new Set(shown)).toEqual(new Set(stories));
  Object.values(routeStories).forEach((id) =>
    expect(
      shown.filter((other) => other === id),
      id,
    ).toHaveLength(screens.length),
  );
});

test("loads a page as a live iframe at 400% and no frame outside the canvas", async ({
  page,
}: Context) => {
  await openBoard(page);
  await setZoom(page, "400%");
  await panTo(page, HOME);
  await expect(
    storyIn(page, HOME).getByRole("heading", { level: 1 }),
  ).toBeVisible();
  const box = await frameOf(page, HOME).boundingBox();
  expect(box?.width).toBeCloseTo(390 * 4, 0);
  await expect(page.locator("[data-story] iframe")).toHaveCount(1);
});

test("a frame is as high as its story", async ({ page }: Context) => {
  await openBoard(page);
  await setZoom(page, "100%");
  // A page that loads above the list pushes it down, so the test pans again until the list stays on the canvas.
  await expect(async () => {
    await panTo(page, LIST);
    await expect(storyIn(page, LIST).getByRole("grid")).toBeVisible({
      timeout: 10_000,
    });
  }).toPass();
  const heights = async () =>
    page.evaluate((id) => {
      const iframe = document.querySelector<HTMLIFrameElement>(
        `[data-story="${id}"] iframe`,
      );
      return {
        frame: iframe?.clientHeight,
        story: iframe?.contentDocument?.body.getBoundingClientRect().height,
        document: iframe?.contentDocument?.documentElement.scrollHeight,
      };
    }, LIST);
  await expect
    .poll(async () => {
      const { frame = 0, story = 0, document = 0 } = await heights();
      return story > 0 && frame === Math.ceil(story) && document === frame;
    })
    .toBe(true);
});

test("shows the screenshots before and after a change", async ({
  page,
}: Context) => {
  const shot = `${HOME}-320-dark`;
  await page.route(
    "**/ui-changes.json",
    async (route: Pick<Route, "fulfill">) => route.fulfill({ json: [shot] }),
  );
  await page.route(
    "**/ui-changes/*.png",
    async (route: Pick<Route, "fulfill">) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="568"/>',
      }),
  );
  await openBoard(page);
  await setZoom(page, "100%");
  const image = frameOf(page, HOME).getByRole("img");
  await page.getByText("修改前").click();
  await expect(image).toHaveAttribute("src", `ui-changes/${shot}-before.png`);
  await panTo(page, HOME);
  const { x = 0, y = 0 } = (await image.boundingBox()) ?? {};
  await page.mouse.move(x + 100, y + 200);
  await page.mouse.down();
  await page.mouse.move(x + 140, y + 200, { steps: 8 });
  await page.mouse.up();
  expect((await image.boundingBox())?.x).toBeCloseTo(x + 40, 0);
  await page.getByText("修改後").click();
  await expect(image).toHaveAttribute("src", `ui-changes/${shot}-after.png`);
  await page.getByText("即時").click();
  await expect(frameOf(page, HOME).locator("iframe")).toBeAttached();
});
