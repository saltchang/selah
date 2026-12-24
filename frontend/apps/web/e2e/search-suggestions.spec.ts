import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";
import { expectAccessible } from "./a11y";
import { createWorkWithScore, describeVersion, workOf } from "./fields";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

type WithPage = Readonly<{ page: Page }>;

const suggestionsUrl = "**/api/v1/search/suggestions?*";

const searchBox = (page: Page) =>
  page.getByRole("searchbox", { name: "搜尋曲庫" });

const suggested = (page: Page, kind: string) =>
  page.getByRole("group", { name: kind }).getByRole("option");

const textOf = (url: string) => new URL(url).searchParams.get("q") ?? "";

/** Two Chinese characters that no other test has, so each kind suggests only what the test creates. */
const newWord = () => {
  const now = Date.now();
  return String.fromCodePoint(
    0x4e00 + (now % 20_000),
    0x4e00 + (Math.floor(now / 20_000) % 20_000),
  );
};

const post = async (page: Page, path: string, data: object) => {
  const created = await page.request.post(path, { data });
  expect(created.status()).toBe(201);
  return ((await created.json()) as { readonly id: string }).id;
};

/** Creates a work, a person, a theme and lyrics with the word. Resolves to the path of each. */
const createMatches = async (page: Page, word: string) => {
  const work = await post(page, "/api/v1/music-works", {
    title: `${word}之歌`,
  });
  const person = await post(page, "/api/v1/people", { name: `王${word}` });
  await post(page, `/api/v1/music-works/${work}/themes`, {
    name: `${word}主題`,
  });
  const title = `E2E suggested lyrics ${Date.now()}`;
  await page.goto("/");
  const created = await createWorkWithScore(page, title);
  const version = await describeVersion(
    page,
    await workOf(created.getByRole("link", { name: title })),
    {
      language: "nan",
      lyrics: [{ kind: "verse", label: "V1", text: `走過${word}\n再走回家` }],
    },
  );
  return {
    作品: `/works/${work}`,
    人物: `/people/${person}`,
    主題: `/search?${new URLSearchParams({ theme: `${word}主題` }).toString()}`,
    歌詞: version,
  };
};

/** Holds each request for suggestions that `holds` accepts until the returned function runs. */
const holdSuggestions = async (
  page: Page,
  holds: (text: string) => boolean,
) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(suggestionsUrl, async (route: Readonly<Route>) => {
    if (holds(textOf(route.request().url()))) await held;
    // The client may have given up the request in the meantime.
    await route.continue().catch(() => undefined);
  });
  return release;
};

test("suggests works, people, themes and lyrics for two characters, marks them, and opens each", async ({
  page,
}: WithPage) => {
  test.setTimeout(60_000);
  const word = newWord();
  const paths = await createMatches(page, word);

  for (const [kind, path] of Object.entries(paths)) {
    await page.goto("/");
    await searchBox(page).fill(word);
    const option = suggested(page, kind);
    await expect(option).toHaveCount(1);
    await expect(option.locator(".selah-highlight").first()).toHaveText(word);
    if (kind === "作品") {
      await expect(page.getByRole("option")).toHaveCount(4);
      await expect(
        page.getByRole("status").filter({ hasText: "4 筆建議" }),
      ).toHaveCount(1);
      await expect(suggested(page, "歌詞").locator("[lang=nan]")).toBeVisible();
      await expectAccessible(page);
    }

    await option.click();

    await expect(page).toHaveURL(path);
    await expect(page.getByRole("option")).toHaveCount(0);
  }
});

for (const shortcut of ["Meta+K", "Control+K"])
  test(`moves to the box with ${shortcut}, and through the suggestions with the arrow keys, Enter and Esc`, async ({
    page,
  }: WithPage) => {
    await page.goto("/");
    const box = searchBox(page);
    await expect(box).toBeEnabled();
    await expect(box).not.toBeFocused();

    await page.keyboard.press(shortcut);
    await expect(box).toBeFocused();
    await page.keyboard.type("000");
    const option = page.getByRole("option");
    await expect(option.first()).toBeVisible();
    const active = async () =>
      page
        .locator("[role=option][data-focused]")
        .evaluateAll((options: readonly Readonly<{ id: string }>[]) =>
          options.map(({ id }) => id),
        );
    expect(await active()).toEqual([]);

    await page.keyboard.press("ArrowDown");
    await expect.poll(active).toHaveLength(1);
    const [first] = await active();
    await page.keyboard.press("ArrowDown");
    await expect.poll(active).not.toEqual([first]);
    await page.keyboard.press("ArrowUp");
    await expect.poll(active).toEqual([first]);

    await page.keyboard.press("Escape");
    await expect(option).toHaveCount(0);
    await expect(box).toBeFocused();
    await expect(box).toHaveValue("000");

    await page.keyboard.press("ArrowDown");
    await expect(option.first()).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await expect.poll(active).toHaveLength(1);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/works\//u);
  });

test("shows only the suggestions for the last text when an earlier answer comes later", async ({
  page,
}: WithPage) => {
  const release = await holdSuggestions(page, (text) => text === "1");
  await page.goto("/");
  const box = searchBox(page);
  const early = page.waitForRequest(
    (request: Readonly<{ url: () => string }>) =>
      request.url().includes("/search/suggestions") &&
      textOf(request.url()) === "1",
  );
  await box.pressSequentially("1");
  await early;

  await box.pressSequentially("2345");
  const works = suggested(page, "作品");
  await expect(works.first()).toContainText("編號 12345");
  const last = await page.getByRole("option").allTextContents();
  release();
  // Long enough for the late answer to arrive.
  await page.waitForTimeout(500);

  expect(await page.getByRole("option").allTextContents()).toEqual(last);
});

test("sends no request for the bopomofo that an input method composes", async ({
  page,
}: WithPage) => {
  await page.goto("/");
  await searchBox(page).focus();
  const asked: string[] = [];
  page.on("request", (request: Readonly<{ url: () => string }>) => {
    if (request.url().includes("/search/suggestions"))
      asked.push(textOf(request.url()));
  });
  const keyboard = await page.context().newCDPSession(page);
  for (const text of ["ㄕ", "ㄕ ㄍ", "ㄕ ㄍㄜ"]) {
    await keyboard.send("Input.imeSetComposition", {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
    // Longer than the client waits before it asks for suggestions.
    await page.waitForTimeout(400);
  }
  expect(asked).toEqual([]);

  await keyboard.send("Input.insertText", { text: "詩歌" });

  await expect(page.getByRole("option").first()).toBeVisible();
  expect(asked).toEqual(["詩歌"]);
});

test("shows that it loads the suggestions, why it failed, and that there are none", async ({
  page,
}: WithPage) => {
  const text = "nothing-has-this-title";
  const release = await holdSuggestions(page, () => true);
  await page.goto("/");
  await searchBox(page).fill(text);
  await expect(page.getByText("搜尋中…")).toBeVisible();
  release();
  await expect(page.getByText(`沒有「${text}」的建議`)).toBeVisible();
  await expectAccessible(page);

  await page.route(suggestionsUrl, async (route: Readonly<Route>) =>
    route.abort(),
  );
  await searchBox(page).fill("0001");
  await expect(page.getByText(/無法連上 selah/u)).toBeVisible();
  await expectAccessible(page);
  await page.unroute(suggestionsUrl);
  await page.getByRole("button", { name: "再試一次" }).click();
  await expect(page.getByRole("option").first()).toBeVisible();
  await expect(searchBox(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
});

test("closes the suggestions with Esc after the screen became wider", async ({
  page,
}: WithPage) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "搜尋曲庫" }).click();
  await searchBox(page).fill("0001");
  await expect(page.getByRole("option").first()).toBeVisible();

  await page.setViewportSize({ width: 1200, height: 900 });

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("option").first()).toBeVisible();
  await expect(searchBox(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
});

test("closes the suggestions when the connection drops in 1200 px", async ({
  page,
}: WithPage) => {
  await page.goto("/");
  await searchBox(page).fill("0001");
  await expect(page.getByRole("option").first()).toBeVisible();

  await page.context().setOffline(true);

  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(page.getByText("搜尋需要連線。")).toBeVisible();
  await page.context().setOffline(false);
  await expect(searchBox(page)).toBeEnabled();
  await expect(page.getByRole("option")).toHaveCount(0);
});

test("says below 1,200 px that searching needs a connection", async ({
  page,
}: WithPage) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/");
  const open = page.getByRole("button", { name: "搜尋曲庫" });
  await expect(open).toBeEnabled();

  await page.context().setOffline(true);

  await expect(open).toBeDisabled();
  await expect(page.getByText("搜尋需要連線。")).toBeVisible();
});

const boxOf = async (element: Readonly<Pick<Locator, "boundingBox">>) => {
  const box = await element.boundingBox();
  if (box === null) throw new Error("The element is not visible");
  return box;
};

for (const width of [640, 768, 1199, 1200])
  test(`shows the suggestions in ${width} px`, async ({ page }: WithPage) => {
    const word = newWord();
    await createMatches(page, word);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const isWide = width >= 1200;
    if (!isWide) await page.getByRole("button", { name: "搜尋曲庫" }).click();
    await searchBox(page).fill(word);
    await expect(page.getByRole("option")).toHaveCount(4);

    const screen = page.getByRole("dialog", { name: "搜尋曲庫" });
    if (isWide) {
      await expect(screen).toHaveCount(0);
      const input = await boxOf(searchBox(page));
      const list = await boxOf(page.getByRole("listbox"));
      expect(list.y).toBeGreaterThan(input.y + input.height);
    } else
      expect(await boxOf(screen)).toEqual({ x: 0, y: 0, width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await expectAccessible(page);
    await page.screenshot({
      path: test.info().outputPath(`suggestions-${width}.png`),
    });

    await page.keyboard.press("Escape");
    await expect(page.getByRole("option")).toHaveCount(0);
  });
