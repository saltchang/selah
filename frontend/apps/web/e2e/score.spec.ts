import { readFileSync } from "node:fs";
import {
  expect,
  test,
  type CDPSession,
  type Page,
  type Route,
} from "@playwright/test";
import { expectAccessible } from "./a11y";
import { runSql, setPassword, setupLink, signIn } from "./admin";
import {
  attach,
  choose,
  createWork,
  describeVersion,
  midi,
  musicXml,
  mxl,
  onlyVersion,
  scorePages,
  uploadScore,
} from "./fields";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

type WithPage = Readonly<{ page: Page }>;

const createVersion = async (page: Page, title: string) =>
  onlyVersion(page, await createWork(page, title));

/** Creates a version with a staff PDF of three pages and a chord PDF of one. Resolves to the path of its score. */
const createScore = async (page: Page, title: string): Promise<string> => {
  const { id } = await createVersion(page, title);
  await uploadScore(page, id, "staff", scorePages(3));
  await uploadScore(page, id, "chord", scorePages(1));
  return `/versions/${id}/score`;
};

/** The page on view, inside the panel of the score type. The reader also draws the pages beside it, which are inert. */
const sheet = (page: Page) =>
  page.locator("[role=tabpanel] [role=tabpanel]:not([inert]) [role=img]");
const pageNumber = (page: Page, shown: number, count: number) =>
  page.locator("span", { hasText: `第 ${shown} 頁，共 ${count} 頁` });

// The first drawing takes up to 10 seconds on a busy machine.
const showsDrawing = async (page: Page) =>
  expect(sheet(page)).toBeVisible({ timeout: 15_000 });

/** The width of the page on the screen, and the width of its drawing in the pixels of the screen. */
const widths = (page: Page) =>
  sheet(page).evaluate((element: unknown) => {
    const canvas = element as HTMLCanvasElement;
    return {
      shown: Math.round(
        canvas.getBoundingClientRect().width * devicePixelRatio,
      ),
      drawn: canvas.width,
      scale: visualViewport?.scale ?? 1,
    };
  });

const isSharpAbove = async (page: Page, width: number) =>
  expect
    .poll(async () => {
      const { shown, drawn, scale } = await widths(page);
      return shown > width && Math.abs(shown - drawn) <= 1 && scale === 1;
    })
    .toBe(true);

const touch = (
  session: Readonly<Pick<CDPSession, "send">>,
  type: "touchStart" | "touchMove" | "touchEnd",
  touchPoints: readonly Readonly<{ x: number; y: number }>[],
) =>
  session.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: [...touchPoints],
  });

test("switches the score type, and keeps it in the URL", async ({
  page,
}: WithPage) => {
  const score = await createScore(page, `E2E score types ${Date.now()}`);
  await page.goto(score.replace("/score", ""));
  await page.getByRole("link", { name: "打開樂譜：五線譜" }).click();
  await expect(page).toHaveURL(`${score}?type=staff`);
  await expect(pageNumber(page, 1, 3)).toBeVisible();
  await showsDrawing(page);
  await expectAccessible(page);

  await page.getByRole("tab", { name: "和弦譜" }).click();

  await expect(page).toHaveURL(`${score}?type=chord`);
  await expect(pageNumber(page, 1, 1)).toBeVisible();
  await expect(page.getByRole("tab", { name: "和弦譜" })).toBeFocused();
  await page.reload();
  await expect(pageNumber(page, 1, 1)).toBeVisible();
});

test("zooms the page with the slider, the buttons and two fingers, and pans it", async ({
  page,
}: WithPage) => {
  await page.goto(await createScore(page, `E2E score zoom ${Date.now()}`));
  await showsDrawing(page);
  const fit = (await widths(page)).shown;

  await page.getByRole("slider").focus();
  for (let press = 0; press < 5; press++) await page.keyboard.press("PageUp");
  await isSharpAbove(page, fit);
  await page.getByRole("button", { name: "符合頁面" }).click();
  await expect.poll(async () => (await widths(page)).shown).toBe(fit);
  await page.getByRole("button", { name: "符合寬度" }).click();
  await isSharpAbove(page, fit);
  await page.getByRole("button", { name: "符合頁面" }).click();
  // The redraw replaces the page, and a replaced page has no position.
  await expect
    .poll(async () => {
      const { shown, drawn } = await widths(page);
      return shown === fit && Math.abs(shown - drawn) <= 1;
    })
    .toBe(true);

  const box = await sheet(page).boundingBox();
  if (box === null) throw new Error("the page is not on the screen");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const session = await page.context().newCDPSession(page);
  const fingers = (gap: number) => [
    { x: x - gap, y },
    { x: x + gap, y },
  ];
  await touch(session, "touchStart", fingers(30));
  await touch(session, "touchMove", fingers(50));
  // The fingers rest until the page is drawn again, and then move on.
  await isSharpAbove(page, fit * 1.5);
  await touch(session, "touchMove", fingers(90));
  await touch(session, "touchEnd", []);
  await isSharpAbove(page, fit * 2);

  const before = await sheet(page).boundingBox();
  await page.mouse.move(x, y);
  await page.mouse.wheel(60, 90);
  await expect
    .poll(async () => {
      const after = await sheet(page).boundingBox();
      return [
        Math.round((before?.x ?? 0) - (after?.x ?? 0)),
        Math.round((before?.y ?? 0) - (after?.y ?? 0)),
      ];
    })
    .toEqual([60, 90]);
  await expect(pageNumber(page, 1, 3)).toBeVisible();
});

test("turns the pages with the buttons, the keyboard and a swipe", async ({
  page,
}: WithPage) => {
  await page.goto(await createScore(page, `E2E score pages ${Date.now()}`));
  await showsDrawing(page);

  await page.getByRole("button", { name: "下一頁" }).click();
  await expect(pageNumber(page, 2, 3)).toBeVisible();
  await expect(page.getByRole("img", { name: "第 2 頁" })).toBeInViewport();
  await page.getByRole("tabpanel", { name: "第 2 頁" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(pageNumber(page, 3, 3)).toBeVisible();
  await page.keyboard.press("PageUp");
  await expect(pageNumber(page, 2, 3)).toBeVisible();
  await expect(page.getByRole("img", { name: "第 2 頁" })).toBeInViewport({
    ratio: 0.9,
  });

  const box = await page
    .getByRole("tabpanel", { name: "第 2 頁" })
    .boundingBox();
  if (box === null) throw new Error("the page is not on the screen");
  const session = await page.context().newCDPSession(page);
  const finger = (share: number) => [
    { x: box.x + box.width * share, y: box.y + box.height / 2 },
  ];
  await touch(session, "touchStart", finger(0.8));
  for (const share of [0.7, 0.55, 0.4, 0.25, 0.1])
    await touch(session, "touchMove", finger(share));
  await touch(session, "touchEnd", []);
  await expect(pageNumber(page, 3, 3)).toBeVisible();
});

test("uploads MusicXML and MIDI files, which the member only downloads", async ({
  page,
}: WithPage) => {
  const title = `E2E score formats ${Date.now()}`;
  const { id, catalog_number: catalogNumber } = await createVersion(
    page,
    title,
  );
  await page.goto(`/versions/${id}/score`);
  await expect(page.getByText("還沒有樂譜檔。")).toBeVisible();
  const form = page.getByRole("form", { name: "上傳樂譜檔" });
  await choose(page, form, "譜種", "五線譜");
  for (const [name, text, format] of [
    ["score.musicxml", musicXml, "MUSICXML"],
    ["score.mxl", mxl, "MXL"],
    ["score.mid", midi, "MIDI"],
  ] as const) {
    await attach(page, form, { name, mimeType: "", text });
    await form.getByRole("button", { name: "上傳", exact: true }).click();
    await expect(
      page.getByRole("button", { name: `下載 ${format}`, exact: true }),
    ).toBeVisible();
  }
  await expect(page.getByText("閱讀器只顯示 PDF 檔。")).toBeVisible();
  await expectAccessible(page);

  await uploadScore(page, id, "staff", scorePages(1));
  await page.reload();
  await showsDrawing(page);
  for (const [format, extension, content] of [
    ["PDF", "pdf", scorePages(1)],
    ["MUSICXML", "musicxml", musicXml],
    ["MIDI", "mid", midi],
  ] as const) {
    const downloading = page.waitForEvent("download");
    await page
      .getByRole("button", { name: `下載 ${format}`, exact: true })
      .click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe(
      `${catalogNumber} ${title} 五線譜.${extension}`,
    );
    expect(readFileSync(await download.path(), "latin1")).toBe(content);
  }
  expect(new URL(page.url()).pathname).toBe(`/versions/${id}/score`);

  await attach(page, form, {
    name: "text.mid",
    mimeType: "audio/midi",
    text: "not a score",
  });
  await form.getByRole("button", { name: "上傳", exact: true }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "請選擇不超過 50 MB 的 PDF、MusicXML 或 MIDI 檔。",
  );
});

test("links to the lyrics of a version that has them", async ({
  page,
}: WithPage) => {
  const work = await createWork(page, `E2E score lyrics ${Date.now()}`);
  const { id } = await onlyVersion(page, work);
  await page.goto(`/versions/${id}/score`);
  await expect(page.getByText("還沒有樂譜檔。")).toBeVisible();
  await expect(page.getByRole("link", { name: "只看歌詞" })).toHaveCount(0);

  await describeVersion(page, work, {
    lyrics: [{ kind: "verse", label: "V1", text: "紙船沿著水溝走" }],
  });
  await page.reload();
  await page.getByRole("link", { name: "只看歌詞" }).click();

  await expect(page).toHaveURL(`/versions/${id}/lyrics`);
});

test("shows that the score loads, why it failed, and that there is none", async ({
  page,
}: WithPage) => {
  const { id } = await createVersion(page, `E2E score states ${Date.now()}`);
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const request = `**/api/v1/versions/${id}`;
  await page.route(request, async (route: Readonly<Route>) => {
    await held;
    await route.fulfill({ status: 500 });
  });
  await page.goto(`/versions/${id}/score`);

  await expect(page.getByText("正在載入版本…")).toBeVisible();
  answer();
  await expect(page.getByRole("alert")).toContainText("伺服器發生錯誤");
  await page.unroute(request);
  await page.getByRole("button", { name: "再試一次" }).click();
  await expect(page.getByText("還沒有樂譜檔。")).toBeVisible();
  await expectAccessible(page);
});

for (const width of [640, 768, 1200])
  test(`fits the score in ${width} px`, async ({ page }: WithPage) => {
    const score = await createScore(page, `E2E score width ${width}`);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(score);
    await showsDrawing(page);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: test.info().outputPath(`score-${width}.png`),
      fullPage: true,
    });
  });

test("lets a contributor and a viewer read the score but not upload one", async ({
  page,
  baseURL,
}: WithPage & Readonly<{ baseURL: string | undefined }>) => {
  const browser = page.context().browser();
  if (!browser) throw new Error("the test runs in a browser");
  const score = await createScore(page, `E2E score roles ${Date.now()}`);
  for (const role of ["contributor", "viewer"]) {
    const email = `e2e-score-${role}-${Date.now()}@selah.test`;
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

    await member.goto(score);
    await showsDrawing(member);
    await expect(member.getByRole("form", { name: "上傳樂譜檔" })).toHaveCount(
      0,
    );
    const refused = await member.request.put(
      `/api/v1${score.replace("/score", "")}/score-files/staff`,
      { data: Buffer.from(scorePages(1)) },
    );
    expect(refused.status()).toBe(403);
    await context.close();
  }
});
