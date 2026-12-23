import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type APIResponse,
  type Page,
  type Route,
} from "@playwright/test";
import { password, runSql, signIn } from "./admin";
import { choose } from "./fields";
import { invitationPath } from "./membership";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

type WithPage = Readonly<{ page: Page }>;
type Scope = Readonly<Pick<Page, "getByRole" | "getByText">>;

const widths = [640, 768, 1200] as const;

const expectAccessible = async (page: Page) =>
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);

const createWork = async (page: Page, title: string) => {
  const created = await page.request.post("/api/v1/music-works", {
    data: { title },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { readonly id: string };
  const listed = await page.request.get(`/api/v1/music-works/${id}/versions`);
  const { items } = (await listed.json()) as {
    readonly items: readonly { readonly id: string }[];
  };
  return { id, versionId: items[0]?.id ?? "" };
};

const creditsOf = (scope: Scope) =>
  scope.getByRole("region", { name: "署名", exact: true });

/** Opens the credit editor of the open record and credits a person, whom `option` names in the list. */
const addCredit = async (
  page: Page,
  role: string,
  name: string,
  option: string,
) => {
  const credits = creditsOf(page);
  const form = credits.getByRole("form", { name: "加入署名" });
  if (!(await form.isVisible()))
    await credits.getByRole("button", { name: "編輯署名" }).click();
  await choose(page, form, "署名角色", role);
  await form.getByRole("combobox", { name: "人物" }).fill(name);
  await page.getByRole("option", { name: option, exact: true }).click();
  await form.getByRole("button", { name: "加入", exact: true }).click();
  await expect(credits.getByText(`已加入${role}：${name}。`)).toBeVisible();
};

const searchFor = async (page: Page, text: string) => {
  await page.getByRole("searchbox", { name: "搜尋曲庫" }).fill(text);
  await page.getByRole("button", { name: "搜尋", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: `「${text}」的搜尋結果` }),
  ).toBeFocused();
};

test("credits a new and an existing person, renames the person everywhere, and removes a credit", async ({
  page,
}: WithPage) => {
  test.setTimeout(90_000);
  const run = Date.now();
  const title = `E2E credited ${run}`;
  const name = `王${run}`;
  const renamed = `李${run}`;
  const work = await createWork(page, title);

  await page.goto(`/works/${work.id}`);
  await addCredit(page, "作詞", name, `建立「${name}」`);
  await addCredit(page, "作詞", name, name);
  await expect(creditsOf(page).getByRole("link", { name })).toHaveCount(1);
  await expectAccessible(page);

  await page.goto(`/versions/${work.versionId}`);
  await addCredit(page, "翻譯", name, name);
  await creditsOf(page).getByRole("link", { name }).click();

  await expect(page).toHaveURL(/\/people\//u);
  const person = page.getByRole("main");
  await expect(
    person.getByRole("region", { name: "作詞" }).getByRole("link"),
  ).toHaveAttribute("href", `/works/${work.id}`);
  await expect(
    person.getByRole("region", { name: "翻譯" }).getByRole("link"),
  ).toHaveAttribute("href", `/versions/${work.versionId}`);
  await expectAccessible(page);
  const { pathname } = new URL(page.url());

  await person.getByRole("button", { name: "編輯", exact: true }).click();
  await person.getByRole("textbox", { name: "名稱" }).fill(renamed);
  await person.getByRole("button", { name: "儲存" }).click();
  await expect(
    person.getByRole("heading", { level: 1, name: renamed }),
  ).toBeVisible();

  for (const path of [`/works/${work.id}`, `/versions/${work.versionId}`]) {
    await page.goto(path);
    await expect(
      creditsOf(page).getByRole("link", { name: renamed }),
    ).toBeVisible();
  }

  await page.goto("/");
  await searchFor(page, renamed);
  await expect(
    page
      .getByRole("region", { name: "人物", exact: true })
      .getByRole("link", { name: renamed }),
  ).toHaveAttribute("href", pathname);
  await expect(
    page.getByRole("main").getByRole("link", { name: title }),
  ).toBeVisible();
  await expectAccessible(page);
  await searchFor(page, name);
  await expect(page.getByText(`找不到「${name}」`)).toBeVisible();

  await page.goto(`/works/${work.id}`);
  await creditsOf(page).getByRole("button", { name: "編輯署名" }).click();
  await creditsOf(page)
    .getByRole("button", { name: `移除作詞：${renamed}` })
    .click();
  await expect(creditsOf(page).getByText("還沒有署名。")).toBeVisible();
  await page.goto(pathname);
  await expect(
    page.getByRole("heading", { level: 1, name: renamed }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "翻譯" })).toBeVisible();
  await expect(page.getByRole("region", { name: "作詞" })).toHaveCount(0);
});

test("lists a person found by name after a work with the name in its title, and before a work credited to the person", async ({
  page,
}: WithPage) => {
  const name = `Finder${Date.now()}`;
  const titled = await createWork(page, `Work of ${name}`);
  const own = await createWork(page, `E2E credited ${Date.now()}`);
  await page.goto(`/works/${own.id}`);
  await addCredit(page, "作曲", name, `建立「${name}」`);

  await page.goto(`/search?q=${name}`);

  const links = page.getByRole("main").getByRole("link");
  const order = async () =>
    (
      await links.evaluateAll(
        (all: readonly Readonly<Pick<Element, "getAttribute">>[]) =>
          all.map(
            (link: Readonly<Pick<Element, "getAttribute">>) =>
              link.getAttribute("href") ?? "",
          ),
      )
    ).filter((href) => !href.startsWith("/versions/"));
  await expect
    .poll(order)
    .toEqual([
      `/works/${titled.id}`,
      expect.stringMatching(/^\/people\//u),
      `/works/${own.id}`,
    ]);
});

test("shows the person page and the credit editor without horizontal overflow", async ({
  page,
}: WithPage) => {
  test.setTimeout(60_000);
  const name = `寬度${Date.now()}`;
  const work = await createWork(page, `E2E widths ${name}`);
  await page.goto(`/works/${work.id}`);
  await addCredit(page, "作詞", name, `建立「${name}」`);
  const person = await creditsOf(page)
    .getByRole("link", { name })
    .getAttribute("href");

  const screens = [
    {
      screen: "person",
      open: async () => {
        await page.goto(person ?? "");
        await expect(page.getByRole("region", { name: "作詞" })).toBeVisible();
      },
    },
    {
      screen: "credits",
      open: async () => {
        await page.goto(`/works/${work.id}`);
        await creditsOf(page).getByRole("button", { name: "編輯署名" }).click();
        await expect(
          creditsOf(page).getByRole("form", { name: "加入署名" }),
        ).toBeVisible();
      },
    },
  ];
  for (const width of widths)
    for (const { screen, open } of screens) {
      await page.setViewportSize({ width, height: 800 });
      await open();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);
      await expectAccessible(page);
      await page.screenshot({
        path: test.info().outputPath(`${screen}-${width}.png`),
      });
    }
});

test("shows that it loads the credited works, why it could not, and that there are none", async ({
  page,
}: WithPage) => {
  const name = `States${Date.now()}`;
  const created = await page.request.post("/api/v1/people", { data: { name } });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { readonly id: string };
  const credits = `**/api/v1/people/${id}/credits*`;
  const answer = Promise.withResolvers<void>();
  await page.route(credits, async (route: Readonly<Pick<Route, "fulfill">>) => {
    await answer.promise;
    await route.fulfill({ status: 500, json: {} });
  });

  await page.goto(`/people/${id}`);
  await expect(page.getByText("載入署名的作品…")).toBeVisible();
  answer.resolve();
  const retry = page.getByRole("button", { name: "再試一次" });
  await expect(retry).toBeVisible();
  await page.unroute(credits);
  await retry.click();

  await expect(page.getByText("還沒有署名的作品。")).toBeVisible();
});

test("shows no edit to a contributor and a viewer, and refuses their changes", async ({
  page,
}: WithPage) => {
  test.setTimeout(60_000);
  const run = Date.now();
  const email = `e2e-people-${run}@selah.test`;
  const work = await createWork(page, `E2E roles ${run}`);
  const created = await page.request.post("/api/v1/people", {
    data: { name: `Roles${run}` },
  });
  const { id } = (await created.json()) as { readonly id: string };
  const credit = `/api/v1/music-works/${work.id}/credits/lyricist/${id}`;
  expect((await page.request.put(credit)).status()).toBe(204);
  const link = await invitationPath(page, email);

  const context = await page
    .context()
    .browser()!
    .newContext({
      ignoreHTTPSErrors: true,
      locale: "zh-Hant-TW",
      baseURL: test.info().project.use.baseURL,
      storageState: { cookies: [], origins: [] },
    });
  const member = await context.newPage();
  await member.goto(link);
  await member.getByLabel("姓名").fill("王小明");
  await member.getByLabel(/^密碼/u).fill(password);
  await member.getByRole("button", { name: "建立帳號" }).click();
  await signIn(member, email);
  await expect(member.getByRole("button", { name: "登出" })).toBeVisible();

  for (const role of ["contributor", "viewer"]) {
    runSql(`UPDATE member SET role = '${role}' WHERE email = '${email}';`);
    await member.goto(`/works/${work.id}`);
    await expect(creditsOf(member).getByRole("link")).toBeVisible();
    await expect(member.getByRole("button", { name: /^編輯/u })).toHaveCount(0);
    await member.goto(`/people/${id}`);
    await expect(member.getByRole("region", { name: "作詞" })).toBeVisible();
    await expect(
      member.getByRole("button", { name: "編輯", exact: true }),
    ).toHaveCount(0);

    const refused = [
      await member.request.post("/api/v1/people", { data: { name: "No" } }),
      await member.request.patch(`/api/v1/people/${id}`, {
        headers: {
          "content-type": "application/merge-patch+json",
          "if-match": '"1"',
        },
        data: JSON.stringify({ name: "No" }),
      }),
      await member.request.put(credit),
      await member.request.delete(credit),
    ];
    expect(
      refused.map((response: Readonly<Pick<APIResponse, "status">>) =>
        response.status(),
      ),
    ).toEqual([403, 403, 403, 403]);
  }
  await context.close();
});
