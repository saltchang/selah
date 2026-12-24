import { expect, test, type Page, type Route } from "@playwright/test";
import { expectAccessible } from "./a11y";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

type WithPage = Readonly<{ page: Page }>;

const createWork = async (page: Page, title: string) => {
  const created = await page.request.post("/api/v1/music-works", {
    data: { title },
  });
  expect(created.status()).toBe(201);
};

const searchFor = async (page: Page, text: string) => {
  await page.getByRole("searchbox", { name: "搜尋曲庫" }).fill(text);
  await page.getByRole("button", { name: "搜尋", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: `「${text}」的搜尋結果` }),
  ).toBeFocused();
};

const works = (page: Page) =>
  page.getByRole("main").getByRole("heading", { level: 2 });

test("finds a work by two adjacent Chinese characters, marks them, and opens the same search in a new tab", async ({
  page,
}: WithPage) => {
  const title = `奇異恩典 ${Date.now()}`;
  await createWork(page, title);
  await page.goto("/");

  await searchFor(page, "異恩");

  const found = page.getByRole("link", { name: title });
  await expect(found).toBeVisible();
  await expect(found.locator(".selah-highlight")).toHaveText("異恩");
  await expect(
    page.getByRole("button", { name: "未填寫語言" }).first(),
  ).toBeVisible();
  await expectAccessible(page);

  const tab = await page.context().newPage();
  await tab.goto(page.url());
  await expect(tab.getByRole("searchbox", { name: "搜尋曲庫" })).toHaveValue(
    "異恩",
  );
  await expect(tab.getByRole("link", { name: title })).toBeVisible();
});

test("shows the version with exactly the catalog number first", async ({
  page,
}: WithPage) => {
  await page.goto("/search?q=12");

  await expect(
    page
      .getByRole("main")
      .getByRole("listitem")
      // Another test can create a theme whose name contains 12, and the page lists themes before works.
      .filter({ has: page.getByRole("heading") })
      .first()
      .getByRole("link", { name: "編號 12", exact: true }),
  ).toBeVisible();
});

test("finds an English word without regard to case", async ({
  page,
}: WithPage) => {
  const word = `Zion${Date.now()}`;
  await createWork(page, `Marching to ${word}`);
  await page.goto("/");

  await searchFor(page, word.toUpperCase());

  await expect(
    page.getByRole("link", { name: `Marching to ${word}` }),
  ).toBeVisible();
});

test("finds a work by its new title at once, and no longer by the old one", async ({
  page,
}: WithPage) => {
  const [before, after] = [`before${Date.now()}`, `after${Date.now()}`];
  await createWork(page, before);
  await page.goto(`/search?q=${before}`);
  await page.getByRole("link", { name: before }).click();
  const panel = page.getByRole("dialog", { name: before });
  await panel.getByRole("button", { name: "編輯", exact: true }).click();
  await panel.getByRole("textbox", { name: "標題", exact: true }).fill(after);
  await panel.getByRole("button", { name: "儲存" }).click();
  const renamed = page.getByRole("dialog", { name: after });
  await renamed.getByRole("button", { name: "關閉" }).click();

  await expect(page).toHaveURL(`/search?q=${before}`);
  await expect(page.getByText(`找不到「${before}」`)).toBeVisible();
  await searchFor(page, after);
  await expect(page.getByRole("link", { name: after })).toBeVisible();
});

test("loads the next page when the member scrolls to the end", async ({
  page,
}: WithPage) => {
  await page.goto("/search?q=music");
  await expect(works(page)).toHaveCount(50);

  await page.keyboard.press("End");

  await expect.poll(() => works(page).count()).toBeGreaterThan(50);
});

test("turns the search off without a connection", async ({
  page,
}: WithPage) => {
  await page.goto("/");
  const box = page.getByRole("searchbox", { name: "搜尋曲庫" });
  await expect(box).toBeEnabled();

  await page.context().setOffline(true);

  await expect(box).toBeDisabled();
  await expect(page.getByText("搜尋需要連線。")).toBeVisible();
  await page.context().setOffline(false);
  await expect(box).toBeEnabled();
});

test("shows that it searches, why it failed, and that it found nothing", async ({
  page,
}: WithPage) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/api/v1/search?*", async (route: Readonly<Route>) => {
    await held;
    await route.abort();
  });
  await page.goto("/search?q=nothing-has-this-title");

  await expect(page.getByText("搜尋中…")).toBeVisible();
  answer();
  await expect(page.getByText(/無法連上 selah/u)).toBeVisible();
  await page.unroute("**/api/v1/search?*");
  await page.getByRole("button", { name: "再試一次" }).click();
  await expect(
    page.getByText("找不到「nothing-has-this-title」"),
  ).toBeVisible();
  await expectAccessible(page);
});

for (const width of [640, 768, 1200])
  test(`fits the results in ${width} px`, async ({ page }: WithPage) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/search?q=0001");
    await expect(works(page).first()).toBeVisible();

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: test.info().outputPath(`search-${width}.png`),
    });
  });

/** Creates a work whose version has the values, and returns its title. */
const createVersion = async (page: Page, values: object) => {
  const title = `E2E filter ${Date.now()}`;
  const created = await page.request.post("/api/v1/music-works", {
    data: { title },
  });
  const { id } = (await created.json()) as { readonly id: string };
  const listed = await page.request.get(`/api/v1/music-works/${id}/versions`);
  const { items } = (await listed.json()) as {
    readonly items: readonly { readonly id: string }[];
  };
  const path = `/api/v1/versions/${items[0]?.id}`;
  const etag = (await page.request.get(path)).headers()["etag"] ?? "";
  const changed = await page.request.patch(path, {
    data: values,
    headers: {
      "content-type": "application/merge-patch+json",
      "if-match": etag,
    },
  });
  expect(changed.status()).toBe(200);
  return title;
};

const pick = async (page: Page, filter: string, value: string) => {
  await page.getByRole("button", { name: filter, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: filter });
  await dialog.getByText(value, { exact: true }).click();
  await expect(dialog.getByRole("checkbox", { name: value })).toBeChecked();
  await dialog.getByRole("button", { name: "完成" }).click();
  await expect(dialog).toHaveCount(0);
};

test("filters by a key and a language without a text, opens the same search in a new tab, and goes back", async ({
  page,
}: WithPage) => {
  const title = await createVersion(page, { key: "Ab", language: "ja" });
  await page.goto("/search");

  await pick(page, "調", "A♭");
  await expect(page).toHaveURL("/search?key=Ab");
  await pick(page, "語言", "日文");

  await expect(page).toHaveURL("/search?key=Ab&lang=ja");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  await expectAccessible(page);

  const tab = await page.context().newPage();
  await tab.goto(page.url());
  await expect(tab.getByText("已套用 2 項篩選：A♭ · 日文")).toBeVisible();
  await expect(tab.getByRole("link", { name: title })).toBeVisible();
  await tab.close();

  await page.goBack();
  await expect(page).toHaveURL("/search?key=Ab");
  await expect(page.getByText("已套用 1 項篩選：A♭")).toBeVisible();
});

test("sets a range of beats per minute with the keyboard, and shows only one type", async ({
  page,
}: WithPage) => {
  await page.goto("/search?q=music&bpm=70-90");
  await expect(works(page).first()).toBeVisible();
  await page.getByRole("button", { name: /^BPM/u }).click();
  const slowest = page.getByRole("slider", { name: /最慢/u });
  await slowest.focus();
  await slowest.press("ArrowRight");
  await expect(page).toHaveURL("/search?q=music&bpm=71-90");
  await expect(slowest).toBeFocused();
  await page.getByRole("button", { name: "完成" }).click();

  await page.getByRole("row", { name: "人物" }).click();
  await expect(page).toHaveURL("/search?q=music&type=person&bpm=71-90");
  await expect(works(page)).toHaveCount(0);
});

test("clears the filters when nothing matches them", async ({
  page,
}: WithPage) => {
  await page.goto("/search?q=0001&key=Eb&bpm=390-400");
  await expect(page.getByText("沒有符合這些條件的結果")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "清除全部條件" }).click();

  await expect(page).toHaveURL("/search?q=0001");
  await expect(works(page).first()).toBeVisible();
});

test("shows that the filters load, why they failed, and that there are none", async ({
  page,
}: WithPage) => {
  const path = "**/api/v1/search/filters";
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(path, async (route: Readonly<Route>) => {
    await held;
    await route.abort();
  });
  await page.goto("/search");
  await expect(page.getByText("正在載入篩選條件…")).toBeVisible();
  answer();
  await expect(page.getByText(/無法連上 selah/u)).toBeVisible();

  await page.unroute(path);
  await page.route(path, (route: Readonly<Route>) =>
    route.fulfill({
      json: {
        keys: [],
        bpm: null,
        time_signatures: [],
        languages: [],
        themes: [],
        score_types: [],
      },
    }),
  );
  await page.getByRole("button", { name: "再試一次" }).click();
  await expect(page.getByText("曲庫還沒有可以篩選的資料。")).toBeVisible();
});

for (const width of [640, 768, 1200])
  test(`opens a filter in ${width} px`, async ({ page }: WithPage) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/search?q=0001&key=Eb&bpm=70-90");
    await expect(works(page).first()).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath(`filters-${width}.png`),
    });
    await page.getByRole("button", { name: /^調/u }).click();
    await expect(page.getByRole("dialog", { name: "調" })).toBeVisible();

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await expectAccessible(page);
    await page.screenshot({
      path: test.info().outputPath(`filter-open-${width}.png`),
    });
  });
