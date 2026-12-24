import {
  expect,
  test,
  type Browser,
  type Page,
  type Route,
} from "@playwright/test";
import { readFileSync } from "node:fs";
import { expectAccessible } from "./a11y";
import { runSql, setPassword, setupLink, signIn } from "./admin";
import { choose, createWork, scorePdf } from "./fields";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

type WithPage = Readonly<{ page: Page }>;
type Contexts = Readonly<Pick<Browser, "newContext">>;

// Above the numbers that the server gives to new versions during the tests, and apart from version-changes.spec.ts.
const unusedNumber = () => 500_000_000 + (Date.now() % 400_000_000);

const api = "/api/v1";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const titleField = (page: Page) =>
  page.getByRole("textbox", { name: "標題", exact: true });
const sameTitles = (page: Page) =>
  page.getByRole("region", { name: "標題相同的作品" });
const versionLinks = (page: Page) =>
  page.getByRole("main").getByRole("link", { name: /^編號 \d+$/u });
const heading = (page: Page, name: string) =>
  expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

/** Presses the delete button of the open record, and then the one of the dialog that asks about it. */
const deleteRecord = async (page: Page) => {
  await button(page, "刪除").click();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText("不能復原");
  await expectAccessible(page);
  await question.getByRole("button", { name: "刪除" }).click();
  await expect(question).toHaveCount(0);
};

const createVersion = async (page: Page, work: string, data: object = {}) => {
  const created = await page.request.post(
    `${api}/music-works/${work}/versions`,
    { data },
  );
  expect(created.status()).toBe(201);
  return ((await created.json()) as { readonly id: string }).id;
};

/** Uploads a PDF score file to the version. Resolves to the path that downloads it. */
const uploadScore = async (page: Page, version: string) => {
  const uploaded = await page.request.put(
    `${api}/versions/${version}/score-files/staff`,
    {
      headers: { "Content-Type": "application/pdf" },
      data: readFileSync(scorePdf),
    },
  );
  expect(uploaded.status()).toBe(200);
  const { id } = (await uploaded.json()) as { readonly id: string };
  return `${api}/score-files/${id}/content`;
};

const statusOf = async (page: Page, path: string) =>
  (await page.request.get(path)).status();

const search = async (page: Page, text: string) => {
  await page.goto(`/search?q=${encodeURIComponent(text)}`);
  await heading(page, `「${text}」的搜尋結果`);
};

test("creates a work with its first version, after it lists the work with the same title", async ({
  page,
}: WithPage) => {
  const title = `E2E new work ${Date.now()}`;
  const number = unusedNumber();
  const existing = await createWork(page, title);
  await page.goto("/search");
  await page.getByRole("main").getByRole("link", { name: "新增作品" }).click();
  await heading(page, "新增作品");

  await titleField(page).fill(title);
  await expect(
    sameTitles(page).getByRole("link", { name: title }),
  ).toHaveAttribute("href", `/works/${existing}`);
  await page.getByLabel("副標題").fill("E2E subtitle");
  await page.getByLabel("編號").fill(String(number));
  await choose(page, page, "語言", "閩南語");
  await page.getByLabel("BPM").fill("72");
  await expectAccessible(page);
  await button(page, "建立作品").click();

  await heading(page, title);
  await expect(page).toHaveURL(/\/works\/[0-9a-f-]{36}$/u);
  expect(new URL(page.url()).pathname).not.toBe(`/works/${existing}`);
  await expect(page.getByText("E2E subtitle")).toBeVisible();
  await expect(versionLinks(page)).toHaveText([`編號 ${number}`]);
});

test("adds a version without a number to a work, and finds it", async ({
  page,
}: WithPage) => {
  const title = `E2E new version ${Date.now()}`;
  await page.goto(`/works/${await createWork(page, title)}`);
  await heading(page, title);
  await expect(versionLinks(page)).toHaveCount(1);

  await button(page, "新增版本").click();
  await choose(page, page, "版本類型", "編曲版本");
  await page.getByLabel("BPM").fill("96");
  await expectAccessible(page);
  await button(page, "新增版本").click();

  await expect(versionLinks(page)).toHaveCount(2);
  const added = page
    .getByRole("region", { name: "編曲版本" })
    .getByRole("link", { name: /^編號 \d+$/u });
  const name = await added.innerText();
  await search(page, name.replace(/\D/gu, ""));
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
});

test("deletes a version with its score file, but not the only version", async ({
  page,
}: WithPage) => {
  const title = `E2E delete version ${Date.now()}`;
  const number = unusedNumber();
  const work = await createWork(page, title);
  const version = await createVersion(page, work, { catalog_number: number });
  const score = await uploadScore(page, version);
  expect(await statusOf(page, score)).toBe(200);
  await search(page, String(number));
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  await page.goto(`/versions/${version}`);
  await deleteRecord(page);

  await expect(page).toHaveURL(`/works/${work}`);
  await expect(versionLinks(page)).toHaveCount(1);
  await expect(page.getByRole("link", { name: `編號 ${number}` })).toHaveCount(
    0,
  );
  expect(await statusOf(page, score)).toBe(404);

  await versionLinks(page).click();
  await expect(button(page, "編輯")).toBeEnabled();
  await expect(button(page, "刪除")).toHaveCount(0);
  const only = new URL(page.url()).pathname;
  expect((await page.request.delete(`${api}${only}`)).status()).toBe(409);
  await search(page, String(number));
  await expect(page.getByText(`找不到「${number}」`)).toBeVisible();
});

test("deletes a work with what belongs to it, and keeps the person, the theme and the related work", async ({
  page,
}: WithPage) => {
  const stamp = Date.now();
  const [title, related] = [`E2E delete ${stamp}`, `E2E related ${stamp}`];
  const theme = `主題${stamp}`;
  const work = await createWork(page, title);
  const other = await createWork(page, related);
  const version = await createVersion(page, work);
  const score = await uploadScore(page, version);
  const created = await page.request.post(`${api}/people`, {
    data: { name: `E2E person ${stamp}` },
  });
  const { id: person } = (await created.json()) as { readonly id: string };
  const credit = `${api}/music-works/${work}/credits/lyricist/${person}`;
  expect((await page.request.put(credit)).status()).toBe(204);
  for (const [kind, data] of [
    ["themes", { name: theme }],
    ["related-works", { music_work_id: other }],
  ] as const)
    expect(
      (
        await page.request.post(`${api}/music-works/${work}/${kind}`, { data })
      ).status(),
    ).toBe(201);
  await page.goto(`/works/${other}`);
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  await page.goto(`/works/${work}`);
  await deleteRecord(page);

  await heading(page, "首頁");
  for (const path of [
    `${api}/music-works/${work}`,
    `${api}/versions/${version}`,
    score,
  ])
    expect(await statusOf(page, path)).toBe(404);
  await page.goto(`/works/${other}`);
  await expect(page.getByText("還沒有相關的作品。")).toBeVisible();
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
  await page.goto(`/people/${person}`);
  await heading(page, `E2E person ${stamp}`);
  const themes = await page.request.get(`${api}/themes`);
  expect(await themes.text()).toContain(theme);
});

test("says that it looks for the same title, why it cannot, and that no work has it", async ({
  page,
}: WithPage) => {
  const { promise: held, resolve: answer } = Promise.withResolvers<null>();
  const request = `**${api}/search?*`;
  await page.route(request, async (route: Readonly<Route>) => {
    await held;
    await route.fulfill({ status: 500 });
  });
  await page.goto("/works/new");
  await titleField(page).fill(`E2E states ${Date.now()}`);
  await expect(page.getByText("正在尋找標題相同的作品…")).toBeVisible();
  answer(null);
  await expect(page.getByText("selah 無法檢查標題相同的作品。")).toBeVisible();
  await page.unroute(request);
  await titleField(page).fill(`E2E no such title ${Date.now()}`);
  await expect(page.getByText("沒有標題相同的作品。")).toBeVisible();
});

for (const width of [640, 768, 1200])
  test(`fits the page of a new work in ${width} px`, async ({
    page,
  }: WithPage) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/works/new");
    await titleField(page).fill("Music work 0001");
    await expect(sameTitles(page)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: test.info().outputPath(`new-music-work-${width}.png`),
      fullPage: true,
    });
  });

/** Signs a new member with the role in, in a browser context of its own. */
const signInAs = async (browser: Contexts, baseURL: string, role: string) => {
  const email = `e2e-create-${role}@selah.test`;
  const context = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    storageState: { cookies: [], origins: [] },
  });
  const member = await context.newPage();
  await setPassword(member, setupLink(email));
  runSql(`UPDATE member SET role = '${role}' WHERE email = '${email}';`);
  await signIn(member, email);
  await heading(member, "首頁");
  return member;
};

for (const { role, creates } of [
  { role: "editor", creates: true },
  { role: "contributor", creates: false },
  { role: "viewer", creates: false },
])
  test(`${creates ? "lets" : "does not let"} the role ${role} create, and does not let it delete`, async ({
    page,
    browser,
    baseURL,
  }: WithPage &
    Readonly<{ browser: Contexts; baseURL: string | undefined }>) => {
    const work = await createWork(page, `E2E ${role} ${Date.now()}`);
    const version = await createVersion(page, work);
    const member = await signInAs(browser, baseURL ?? "", role);
    const offered = creates ? 1 : 0;

    await member.goto("/search");
    await expect(member.getByText("Music work 0001").first()).toBeVisible();
    await expect(
      member.getByRole("main").getByRole("link", { name: "新增作品" }),
    ).toHaveCount(offered);
    await member.goto("/works/new");
    await heading(member, creates ? "新增作品" : "找不到頁面");
    await member.goto(`/works/${work}`);
    await expect(versionLinks(member)).toHaveCount(2);
    await expect(button(member, "新增版本")).toHaveCount(offered);
    await expect(button(member, "刪除")).toHaveCount(0);
    await member.goto(`/versions/${version}`);
    await expect(member.getByText("還沒有歌詞。")).toBeVisible();
    await expect(button(member, "刪除")).toHaveCount(0);

    const status = creates ? 201 : 403;
    const post = async (path: string, data: object) =>
      (await member.request.post(`${api}${path}`, { data })).status();
    expect(await post("/music-works", { title: `E2E by ${role}` })).toBe(
      status,
    );
    expect(await post(`/music-works/${work}/versions`, {})).toBe(status);
    for (const path of [`/versions/${version}`, `/music-works/${work}`])
      expect((await member.request.delete(`${api}${path}`)).status()).toBe(403);
    await member.context().close();
  });
