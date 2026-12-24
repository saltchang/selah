import { expect, test, type Page, type Route } from "@playwright/test";
import { expectAccessible } from "./a11y";
import { runSql, setPassword, setupLink, signIn } from "./admin";
import {
  choose,
  createWorkWithScore,
  describeVersion,
  openNewVersion,
  workOf,
} from "./fields";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

type WithPage = Readonly<{ page: Page }>;
type Section = Readonly<{ kind: string; label: string; text: string }>;

// Written for selah (docs/architecture/security.md#著作權).
const verse: Section = {
  kind: "verse",
  label: "V1",
  text: "紙船沿著水溝走\n載著一顆小石頭",
};
const chorus: Section = {
  kind: "chorus",
  label: "C",
  text: "慢慢走，慢慢走\n雨停了也不用回頭",
};
const bridge: Section = { kind: "bridge", label: "B", text: "橋下有風" };

/** Creates a work whose version has these lyrics. Resolves to the path of the version. */
const createLyrics = async (
  page: Page,
  title: string,
  lyrics: readonly Section[],
) => {
  const list = await createWorkWithScore(page, title);
  return describeVersion(
    page,
    await workOf(list.getByRole("link", { name: title })),
    {
      language: "nan",
      lyrics,
    },
  );
};

/** The names of the sections that the page shows, in their order. */
const sectionNames = (page: Page) =>
  page.getByRole("group", { name: / · (主歌|副歌|橋段)$/u });

// In a keyboard drag, React Aria moves focus to the next drop target some frames after the key, and the next key acts
// on the focused target.
const pressAndMoveFocus = async (page: Page, key: string) => {
  const before = await page.evaluateHandle(() => document.activeElement);
  await page.keyboard.press(key);
  await expect
    .poll(async () =>
      before.evaluate((element: unknown) => element === document.activeElement),
    )
    .toBe(false);
};

test("adds, moves, changes and deletes sections of the lyrics", async ({
  page,
}: WithPage) => {
  const panel = await openNewVersion(page, `E2E lyrics ${Date.now()}`);
  await expect(panel.getByText("還沒有歌詞。")).toBeVisible();
  await expect(panel.getByRole("link", { name: "只看歌詞" })).toHaveCount(0);

  await panel.getByRole("button", { name: "編輯", exact: true }).click();
  await choose(page, panel, "語言", "閩南語");
  const added = [
    { ...verse, type: "主歌" },
    { ...chorus, type: "副歌" },
    { ...bridge, type: "橋段" },
  ];
  for (const [index, { label, text, type }] of added.entries()) {
    await panel.getByRole("button", { name: "新增段落" }).click();
    const unnamed = panel.getByRole("group", { name: `段落 ${index + 1}` });
    await expect(unnamed.getByLabel("標籤")).toBeFocused();
    if (type !== "主歌") await choose(page, unnamed, "段落類型", type);
    await unnamed.getByLabel("文字").fill(text);
    await unnamed.getByLabel("標籤").fill(label);
  }
  await expectAccessible(page);
  await panel.getByRole("button", { name: "儲存" }).click();

  await expect(sectionNames(page)).toHaveText([/紙船/u, /慢慢走/u, /橋下/u]);
  await expect(panel.locator("[lang=nan]")).toContainText("紙船沿著水溝走");
  await expectAccessible(page);

  await panel.getByRole("button", { name: "編輯", exact: true }).click();
  const rows = panel.getByRole("grid", { name: "段落的順序" }).getByRole("row");
  await expect(rows).toHaveText([/^V1/u, /^C/u, /^B/u]);
  // React Aria Components lets the pointer drag the whole row, so the row, not the drag Button, takes the pointer.
  await rows.nth(2).dragTo(rows.nth(0), { targetPosition: { x: 80, y: 4 } });
  await expect(rows).toHaveText([/^B/u, /^V1/u, /^C/u]);

  await rows.nth(0).getByRole("button").focus();
  await pressAndMoveFocus(page, "Enter");
  await pressAndMoveFocus(page, "ArrowDown");
  await page.keyboard.press("Enter");
  await expect(rows).toHaveText([/^V1/u, /^B/u, /^C/u]);

  await panel
    .getByRole("group", { name: "C", exact: true })
    .getByLabel("文字")
    .fill("新的副歌只有一行");
  await panel.getByRole("button", { name: "刪除 V1" }).click();
  await panel.getByRole("button", { name: "儲存" }).click();

  await expect(sectionNames(page)).toHaveText([/橋下/u, /新的副歌只有一行/u]);
});

test("shows only the lyrics, in the language of the version, and jumps to a section", async ({
  page,
}: WithPage) => {
  const long = Array.from({ length: 30 }, (_, line) => `第 ${line + 1} 行`);
  const version = await createLyrics(page, `E2E only lyrics ${Date.now()}`, [
    { ...verse, text: long.join("\n") },
    chorus,
    bridge,
  ]);
  await page.goto(version);
  await page.getByRole("link", { name: "只看歌詞" }).click();

  await expect(page).toHaveURL(`${version}/lyrics`);
  const target = page.getByRole("group", { name: "C · 副歌" });
  await expect(target).not.toBeInViewport();
  await expect(page.locator("[lang=nan]")).toContainText("慢慢走");
  await expect(page.getByRole("button", { name: "編輯" })).toHaveCount(0);
  await expect(page.getByText("五線譜")).toHaveCount(0);
  await expectAccessible(page);

  await page
    .getByRole("navigation", { name: "段落" })
    .getByRole("link", { name: "C", exact: true })
    .click();

  await expect(target).toBeInViewport({ ratio: 1 });
  await expect(target).toBeFocused();
});

test("finds a version by its lyrics under a work with the words in its title, and by new lyrics at once", async ({
  page,
}: WithPage) => {
  const [words, changed] = [`溪石${Date.now()}`, `紙傘${Date.now()}`];
  // Before the other title in the order of the titles, so only the rank puts it second.
  const title = `A 之歌 ${Date.now()}`;
  const version = await createLyrics(page, title, [
    { ...verse, text: `走過${words}\n再走回家` },
  ]);
  await page.request.post("/api/v1/music-works", {
    data: { title: `${words}之歌` },
  });

  await page.goto(`/search?q=${words}`);
  const hits = page.getByRole("main").getByRole("heading", { level: 2 });
  await expect(hits).toHaveText([`${words}之歌`, title]);
  const excerpt = page.locator("[lang=nan]");
  await expect(excerpt).toContainText("再走回家");
  await expect(excerpt.locator(".selah-highlight")).toHaveText(words);
  await expectAccessible(page);

  await page.goto(version);
  await page.getByRole("button", { name: "編輯", exact: true }).click();
  await page
    .getByRole("group", { name: "V1", exact: true })
    .getByLabel("文字")
    .fill(`撐著${changed}`);
  await page.getByRole("button", { name: "儲存" }).click();
  await expect(page.getByText(`撐著${changed}`)).toBeVisible();
  await page.goto(`/search?q=${changed}`);
  await expect(hits).toHaveText([title]);
});

for (const suffix of ["", "/lyrics"])
  test(`shows that /versions/<id>${suffix} loads, why it failed, and that there are no lyrics`, async ({
    page,
  }: WithPage) => {
    const version = await createLyrics(
      page,
      `E2E lyrics states ${suffix} ${Date.now()}`,
      [],
    );
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const request = `**/api/v1${version}`;
    await page.route(request, async (route: Readonly<Route>) => {
      await held;
      await route.fulfill({ status: 500 });
    });
    await page.goto(`${version}${suffix}`);

    await expect(page.getByText("正在載入版本…")).toBeVisible();
    answer();
    await expect(page.getByRole("alert")).toContainText("伺服器發生錯誤");
    await page.unroute(request);
    await page.getByRole("button", { name: "再試一次" }).click();
    await expect(page.getByText("還沒有歌詞。")).toBeVisible();
    await expectAccessible(page);
  });

for (const width of [640, 768, 1200])
  test(`fits the lyrics in ${width} px`, async ({ page }: WithPage) => {
    const version = await createLyrics(page, `E2E lyrics width ${width}`, [
      verse,
      chorus,
      bridge,
    ]);
    await page.setViewportSize({ width, height: 900 });
    for (const [name, path] of [
      ["version", version],
      ["lyrics", `${version}/lyrics`],
    ] as const) {
      await page.goto(path);
      await expect(sectionNames(page)).toHaveCount(3);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: test.info().outputPath(`${name}-${width}.png`),
        fullPage: true,
      });
    }
  });

test("lets a contributor and a viewer read the lyrics but not change them", async ({
  page,
  baseURL,
}: WithPage & Readonly<{ baseURL: string | undefined }>) => {
  const browser = page.context().browser();
  if (!browser) throw new Error("the test runs in a browser");
  const version = await createLyrics(page, `E2E lyrics roles ${Date.now()}`, [
    verse,
  ]);
  for (const role of ["contributor", "viewer"]) {
    const email = `e2e-lyrics-${role}@selah.test`;
    const context = await browser.newContext({
      baseURL: baseURL ?? "",
      ignoreHTTPSErrors: true,
      storageState: { cookies: [], origins: [] },
    });
    const member = await context.newPage();
    await setPassword(member, setupLink(email));
    runSql(`UPDATE member SET role = '${role}' WHERE email = '${email}';`);
    await signIn(member, email);
    await expect(
      member.getByRole("heading", { level: 1, name: "作品" }),
    ).toBeVisible();

    await member.goto(version);
    await expect(member.getByText("紙船沿著水溝走")).toBeVisible();
    await expect(member.getByRole("button", { name: "編輯" })).toHaveCount(0);
    const refused = await member.request.patch(`/api/v1${version}`, {
      headers: {
        "Content-Type": "application/merge-patch+json",
        "If-Match": '"2"',
      },
      data: { lyrics: [] },
    });
    expect(refused.status()).toBe(403);
    await context.close();
  }
});
