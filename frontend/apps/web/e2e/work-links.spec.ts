import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";
import { runSql, setPassword, setupLink, signIn } from "./admin";
import { choose } from "./fields";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

type WithPage = Readonly<{ page: Page }>;

const createWork = async (page: Page, title: string): Promise<string> => {
  const created = await page.request.post("/api/v1/music-works", {
    data: { title },
  });
  expect(created.status()).toBe(201);
  return ((await created.json()) as { readonly id: string }).id;
};

const add = async (page: Page, id: string, kind: string, data: object) => {
  const added = await page.request.post(`/api/v1/music-works/${id}/${kind}`, {
    data,
  });
  expect(added.ok()).toBe(true);
};

const section = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

// `fill` scrolls to the field and types at once, and the scroll then closes the options and clears the text.
const typeInView = async (
  field: Readonly<Pick<Locator, "click" | "fill">>,
  text: string,
) => {
  await field.click();
  await field.fill(text);
};

const search = async (page: Page, text: string) => {
  await page.goto(`/search?q=${encodeURIComponent(text)}`);
  await expect(
    page.getByRole("heading", { level: 1, name: `「${text}」的搜尋結果` }),
  ).toBeVisible();
};

const expectAccessible = async (page: Page) =>
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);

test("adds themes to a work, finds the work by them, and removes one", async ({
  page,
}: WithPage) => {
  const stamp = Date.now();
  // The existing theme reads as a number.
  const [title, existing, created] = [
    `E2E themes ${stamp}`,
    `2026${stamp}`,
    `新主題${stamp}`,
  ];
  const id = await createWork(page, title);
  const other = `E2E themed ${stamp}`;
  await add(page, await createWork(page, other), "themes", { name: existing });
  await page.goto(`/works/${id}`);
  const themes = section(page, "主題");
  await themes.getByRole("button", { name: "編輯主題" }).click();

  const field = themes.getByRole("combobox", { name: "新增主題" });
  await typeInView(field, existing);
  await page.getByRole("option", { name: existing }).click();
  await themes.getByRole("button", { name: "新增", exact: true }).click();
  await expect(themes.getByText(`已新增「${existing}」。`)).toBeVisible();
  await field.fill(created);
  await field.press("Escape");
  await themes.getByRole("button", { name: "新增", exact: true }).click();
  await expect(themes.getByRole("link", { name: created })).toBeVisible();
  await expectAccessible(page);

  await themes.getByRole("link", { name: existing }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "搜尋", exact: true }),
  ).toBeFocused();
  await expect(page.getByText(`已套用 1 項篩選：${existing}`)).toBeVisible();
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  await expect(page.getByRole("link", { name: other })).toBeVisible();
  await expect(
    page.getByRole("button", { name: `「${title}」的樂譜` }),
  ).toBeVisible();
  await page.getByRole("button", { name: `把「${title}」存到裝置` }).click();
  await expect(page.getByText(`已把「${title}」存到裝置。`)).toBeVisible();
  await expectAccessible(page);

  await search(page, created);
  await expect(
    section(page, "主題").getByRole("link", { name: created }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  await page.goto(`/works/${id}`);
  await themes.getByRole("button", { name: "編輯主題" }).click();
  await themes.getByRole("button", { name: `移除「${created}」` }).click();
  await expect(themes.getByRole("link", { name: created })).toHaveCount(0);
  await search(page, created);
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
});

test("adds a scripture reference, refuses an end before the start, and removes it", async ({
  page,
}: WithPage) => {
  const title = `E2E scripture ${Date.now()}`;
  const id = await createWork(page, title);
  await page.goto(`/works/${id}`);
  const references = section(page, "經文出處");
  await references.getByRole("button", { name: "編輯經文出處" }).click();
  await typeInView(references.getByRole("combobox", { name: "書卷" }), "俄巴");
  await page.getByRole("option", { name: "俄巴底亞書" }).click();
  await references.getByLabel("開始的章").fill("1");
  await references.getByLabel("開始的節").fill("9");
  await references.getByLabel("結束的節").fill("8");
  await references.getByRole("button", { name: "新增經文出處" }).click();
  await expect(references.getByText("結束不能在開始之前。")).toBeVisible();
  await expect(references.getByLabel("結束的節")).toBeFocused();
  await expectAccessible(page);

  await references.getByLabel("結束的節").fill("12");
  await references.getByRole("button", { name: "新增經文出處" }).click();
  await expect(references.getByRole("listitem")).toContainText(
    "俄巴底亞書 1:9–12",
  );
  await search(page, "俄巴底亞書");
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  // A reload returns to the language of the browser, so the test opens the work from the results.
  await choose(page, page.getByRole("contentinfo"), "語言", "English");
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByText("Obadiah 1:9–12")).toBeVisible();

  await page.goto(`/works/${id}`);
  await references.getByRole("button", { name: "編輯經文出處" }).click();
  await references
    .getByRole("button", { name: "移除「俄巴底亞書 1:9–12」" })
    .click();
  await expect(references.getByText("還沒有經文出處。")).toBeVisible();
  await search(page, "俄巴底亞書");
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);

  const refused = await page.request.post(
    `/api/v1/music-works/${id}/scripture-references`,
    {
      data: {
        book: "OBA",
        start_chapter: 1,
        start_verse: 9,
        end_chapter: 1,
        end_verse: 8,
      },
    },
  );
  expect(refused.status()).toBe(422);
});

test("relates two works, shows each one in the other, and separates them", async ({
  page,
}: WithPage) => {
  const stamp = Date.now();
  const [title, other] = [`relate${stamp} one`, `relate${stamp} two`];
  const id = await createWork(page, title);
  const otherId = await createWork(page, other);
  await page.goto(`/works/${id}`);
  const related = section(page, "相關的作品");
  await related.getByRole("button", { name: "編輯相關的作品" }).click();
  await related.getByRole("button", { name: "從曲庫選擇作品" }).click();
  const picker = page.getByRole("dialog", { name: "選擇相關的作品" });
  await picker.getByRole("searchbox").fill(`relate${stamp}`);
  await expect(picker.getByRole("row", { name: other })).toBeVisible();
  await expect(picker.getByRole("row", { name: title })).toHaveCount(0);
  await expectAccessible(page);
  await picker.getByRole("row", { name: other }).click();
  await picker.getByRole("button", { name: "完成" }).click();

  await related.getByRole("link", { name: other }).click();
  await expect(page).toHaveURL(`/works/${otherId}`);
  await expect(related.getByRole("link", { name: title })).toBeVisible();

  await page.goto(`/works/${otherId}`);
  await related.getByRole("button", { name: "編輯相關的作品" }).click();
  await related.getByRole("button", { name: `移除「${title}」` }).click();
  await expect(related.getByText("還沒有相關的作品。")).toBeVisible();
  await page.goto(`/works/${id}`);
  await expect(related.getByText("還沒有相關的作品。")).toBeVisible();

  const refused = await page.request.post(
    `/api/v1/music-works/${id}/related-works`,
    { data: { music_work_id: id } },
  );
  expect(refused.status()).toBe(422);
});

test("shows a contributor and a viewer the links without the operations that change them", async ({
  page,
}: WithPage) => {
  const id = await createWork(page, `E2E links of a viewer ${Date.now()}`);
  await add(page, id, "themes", { name: "E2E" });
  const email = `e2e-links-${Date.now()}@selah.test`;
  const context = await page
    .context()
    .browser()!
    .newContext({
      baseURL: test.info().project.use.baseURL,
      ignoreHTTPSErrors: true,
      locale: "zh-Hant-TW",
      storageState: { cookies: [], origins: [] },
    });
  const member = await context.newPage();
  await setPassword(member, setupLink(email));
  await signIn(member, email);
  await expect(
    member.getByRole("heading", { level: 1, name: "作品" }),
  ).toBeVisible();
  for (const role of ["contributor", "viewer"]) {
    runSql(`UPDATE member SET role = '${role}' WHERE email = '${email}';`);
    await member.goto(`/works/${id}`);
    await expect(
      member.getByRole("link", { name: "E2E", exact: true }),
    ).toBeVisible();
    await expect(
      member.getByRole("main").getByRole("button", { name: /編輯/u }),
    ).toHaveCount(0);
    const refused = await member.request.post(
      `/api/v1/music-works/${id}/themes`,
      { data: { name: "refused" } },
    );
    expect(refused.status()).toBe(403);
  }
  await context.close();
});

test("shows that each section loads, why it failed, and that it is empty", async ({
  page,
}: WithPage) => {
  const id = await createWork(page, `E2E link states ${Date.now()}`);
  const links = /\/api\/v1\/music-works\/[^/]+\/(themes|scripture|related)/u;
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(links, async (route: Readonly<Route>) => {
    await held;
    await route.abort();
  });
  await page.goto(`/works/${id}`);
  const names = ["主題", "經文出處", "相關的作品"];

  for (const name of names)
    await expect(
      section(page, name).getByText(`正在載入${name}…`),
    ).toBeVisible();
  answer();
  for (const name of names)
    await expect(
      section(page, name).getByText(/無法連上 selah/u),
    ).toBeVisible();
  await expectAccessible(page);
  await page.unroute(links);
  for (const name of names) {
    await section(page, name).getByRole("button", { name: "再試一次" }).click();
    await expect(
      section(page, name).getByText(`還沒有${name}。`),
    ).toBeVisible();
  }
  await expectAccessible(page);
});

for (const width of [640, 768, 1200])
  test(`fits the links of a work in ${width} px`, async ({
    page,
  }: WithPage) => {
    const id = await createWork(page, `E2E links at ${width}`);
    const other = await createWork(page, `E2E related at ${width}`);
    await add(page, id, "themes", { name: "恩典" });
    await add(page, id, "themes", { name: "救恩" });
    await add(page, id, "scripture-references", {
      book: "EPH",
      start_chapter: 2,
      start_verse: 8,
      end_chapter: 2,
      end_verse: 9,
    });
    await add(page, id, "related-works", { music_work_id: other });
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/works/${id}`);
    await expect(page.getByText("以弗所書 2:8–9")).toBeVisible();
    await expect(
      page.getByRole("link", { name: `E2E related at ${width}` }),
    ).toBeVisible();

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: test.info().outputPath(`work-links-${width}.png`),
      fullPage: true,
    });
  });
