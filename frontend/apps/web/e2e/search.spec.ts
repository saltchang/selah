import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

type WithPage = Readonly<{ page: Page }>;
type Found = Readonly<{
  items: readonly Readonly<{ music_work: Readonly<{ title: string }> }>[];
}>;

const createWork = async (page: Page, title: string) => {
  const created = await page.request.post("/api/v1/music-works", {
    data: { title },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { readonly id: string };
  const listed = await page.request.get(`/api/v1/music-works/${id}/versions`);
  const { items } = (await listed.json()) as {
    readonly items: readonly { readonly catalog_number: number }[];
  };
  return { id, number: items[0]?.catalog_number ?? 0 };
};

const searchApi = (page: Page, text: string) =>
  page.request.get("/api/v1/search", { params: { q: text } });

const titlesFor = async (page: Page, text: string) => {
  const response = await searchApi(page, text);
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as Found;
  return items.map(({ music_work }) => music_work.title);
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

const expectAccessible = async (page: Page) =>
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);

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
  await panel.getByRole("button", { name: "編輯" }).click();
  await panel.getByRole("textbox", { name: "標題", exact: true }).fill(after);
  await panel.getByRole("button", { name: "儲存" }).click();
  const renamed = page.getByRole("dialog", { name: after });
  await renamed.getByRole("button", { name: "關閉" }).click();

  await expect(page).toHaveURL(`/search?q=${before}`);
  await expect(page.getByText(`找不到「${before}」`)).toBeVisible();
  await searchFor(page, after);
  await expect(page.getByRole("link", { name: after })).toBeVisible();
});

test("takes %, _, quotes and a backslash as the characters themselves, and refuses a text that is too long", async ({
  page,
}: WithPage) => {
  const special = `100%_"it's"\\${Date.now()}`;
  await createWork(page, special);

  expect(await titlesFor(page, special)).toEqual([special]);
  for (const text of ["%", "_", '"', "'", "\\"]) {
    const titles = await titlesFor(page, text);
    expect(titles).toContain(special);
    expect(titles.filter((title) => !title.includes(text))).toEqual([]);
  }
  expect((await searchApi(page, "a".repeat(201))).status()).toBe(422);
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
