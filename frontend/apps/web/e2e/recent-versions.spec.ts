import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type Browser,
  type Page,
  type Route,
} from "@playwright/test";
import {
  expectHome,
  memberSession,
  setPassword,
  setupLink,
  signIn,
  signOut,
} from "./admin";
import {
  createVersion,
  createWork,
  createWorkWithScore,
  onlyVersion,
  workOf,
} from "./fields";

type WithPage = Readonly<{ page: Page }>;
type WithBrowser = WithPage &
  Readonly<{
    browser: Readonly<Pick<Browser, "newContext">>;
    baseURL: string | undefined;
  }>;

// Each test signs in a member of its own, because the other tests also open versions as the shared administrator.
test.use({ storageState: { cookies: [], origins: [] } });

const api = "/api/v1/recent-versions";

const newMember = async (page: Page, name: string): Promise<string> => {
  const email = `e2e-recent-${name}-${Date.now()}@selah.test`;
  await setPassword(page, setupLink(email));
  await signIn(page, email);
  await expectHome(page);
  return email;
};

const recent = (page: Page) =>
  page.getByRole("region", { name: "最近開過的版本" });

const titles = (page: Page) => recent(page).getByRole("link");

const box = (page: Page) => page.getByRole("searchbox", { name: "搜尋曲庫" });

// One at a time: many requests at once use up the database connections of the server, which then answers 503.
const createVersions = async (page: Page, titled: readonly string[]) => {
  const created = [];
  for (const title of titled) {
    const work = await createWork(page, title);
    const { id } = await onlyVersion(page, work);
    created.push({ title, work, id });
  }
  return created;
};

type Created = Readonly<Awaited<ReturnType<typeof createVersions>>[number]>;

/** Opens a page of a version, and resolves once the server has recorded it. */
const open = async (page: Page, path: string) => {
  const recorded = page.waitForResponse(`**${api}/*`);
  await page.goto(path);
  expect((await recorded).status()).toBe(204);
};

/** The titles of the list that the device keeps. */
const keptTitles = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<readonly string[]>((resolve) => {
        const opening = indexedDB.open("selah-offline");
        opening.onsuccess = () => {
          const db = opening.result;
          const kept = db
            .transaction("recent-versions")
            .objectStore("recent-versions")
            .get("mine");
          kept.onsuccess = () => {
            db.close();
            const list = (kept.result ?? []) as readonly {
              readonly work: { readonly title: string };
            }[];
            resolve(list.map(({ work }) => work.title));
          };
        };
      }),
  );

const threeTitles = () => {
  const stamp = Date.now();
  return ["A", "B", "C"].map((name) => `E2E recent ${name} ${stamp}`);
};

test("lists the opened versions from the last one, each once, on every device of the member, and opens one", async ({
  page,
  browser,
  baseURL,
}: WithBrowser) => {
  test.setTimeout(60_000);
  const email = await newMember(page, "devices");
  await expect(page.getByText("還沒有開過版本")).toBeVisible();
  const [first, second, third] = (await createVersions(
    page,
    threeTitles(),
  )) as [Created, Created, Created];
  await open(page, `/versions/${first.id}`);
  await open(page, `/versions/${second.id}/score`);
  await open(page, `/versions/${third.id}/score`);
  await open(page, `/versions/${second.id}`);

  await page.goto("/");
  await expect(box(page)).toBeEnabled();
  const expected = [second.title, third.title, first.title];
  await expect(titles(page)).toHaveText(expected);
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(a11y.violations).toEqual([]);

  const context = await browser.newContext({
    baseURL: baseURL ?? "",
    ignoreHTTPSErrors: true,
    locale: "zh-Hant-TW",
    storageState: { cookies: [], origins: [] },
  });
  const other = await context.newPage();
  await other.goto("/");
  await signIn(other, email);
  await expect(titles(other)).toHaveText(expected);
  await context.close();

  await titles(page).last().click();
  await expect(
    page.getByRole("dialog", { name: `${first.title}，編號` }),
  ).toBeVisible();
  await expect(page).toHaveURL(`/versions/${first.id}`);
});

test("keeps the last 20 versions, drops a deleted one, and shows an administrator no other member's", async ({
  page,
  browser,
  baseURL,
}: WithBrowser) => {
  await newMember(page, "limit");
  const stamp = Date.now();
  const versions = await createVersions(
    page,
    Array.from({ length: 21 }, (_, index) => index).map(
      (index) => `E2E recent ${stamp} ${index}`,
    ),
  );
  for (const { id } of versions)
    expect((await page.request.put(`${api}/${id}`)).status()).toBe(204);

  await page.goto("/");
  const newestFirst = versions.map(({ title }: Created) => title).reverse();
  await expect(titles(page)).toHaveText(newestFirst.slice(0, 20));

  const context = await browser.newContext({
    baseURL: baseURL ?? "",
    ignoreHTTPSErrors: true,
    storageState: memberSession,
  });
  const listed = await context.request.get(api);
  expect(listed.status()).toBe(200);
  expect(await listed.text()).not.toContain(`E2E recent ${stamp}`);
  await context.close();

  const { id: last = "", work = "" } = versions.at(-1) ?? {};
  // The server refuses to delete the only version of a work.
  await createVersion(page, work);
  const found = await page.request.get(`/api/v1/versions/${last}`);
  const deleted = await page.request.delete(`/api/v1/versions/${last}`, {
    headers: { "If-Match": found.headers()["etag"] ?? "" },
  });
  expect(deleted.status()).toBe(204);
  await page.reload();
  await expect(titles(page)).toHaveText(newestFirst.slice(1, 20));
});

test("shows the version and its score as usual when the record fails", async ({
  page,
}: WithPage) => {
  await newMember(page, "fails");
  const title = `E2E recent fails ${Date.now()}`;
  const [{ id }] = (await createVersions(page, [title])) as [Created];
  await page.route(`**${api}/*`, (route: Readonly<Route>) =>
    route.fulfill({ status: 500 }),
  );

  for (const path of [`/versions/${id}`, `/versions/${id}/score`]) {
    const refused = page.waitForResponse(`**${api}/*`);
    await page.goto(path);
    expect((await refused).status()).toBe(500);
    await expect(
      page.getByRole("heading", { level: 1, name: title }),
    ).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
});

test("shows that the recent versions load, why they failed, and lists them after a retry", async ({
  page,
}: WithPage) => {
  await newMember(page, "states");
  const { promise: held, resolve: answer } = Promise.withResolvers<null>();
  await page.route(`**${api}`, async (route: Readonly<Route>) => {
    await held;
    await route.fulfill({ status: 500 });
  });
  await page.reload();

  await expect(page.getByText("正在載入最近開過的版本…")).toBeVisible();
  answer(null);
  await expect(recent(page).getByRole("alert")).toContainText("伺服器發生錯誤");
  await page.unroute(`**${api}`);
  await recent(page).getByRole("button", { name: "再試一次" }).click();
  await expect(page.getByText("還沒有開過版本")).toBeVisible();
});

test("lists the versions offline with what needs a connection, and nothing to the next member of the device", async ({
  page,
}: WithPage) => {
  test.setTimeout(90_000);
  await newMember(page, "offline");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const stamp = Date.now();
  const [saved, unsaved] = [`E2E saved ${stamp}`, `E2E unsaved ${stamp}`];
  const list = await createWorkWithScore(page, saved);
  await list.getByRole("button", { name: `把「${saved}」存到裝置` }).click();
  await expect(list.getByText(`已把「${saved}」存到裝置。`)).toBeVisible();
  const work = await workOf(list.getByRole("link", { name: saved }));
  const [other] = (await createVersions(page, [unsaved])) as [Created];
  await open(page, `/versions/${(await onlyVersion(page, work)).id}`);
  await open(page, `/versions/${other.id}`);
  await page.goto("/");
  await expect(titles(page)).toHaveText([unsaved, saved]);

  // The page shows the list before the device has stored it, and a reload stops that write.
  await expect.poll(() => keptTitles(page)).toEqual([unsaved, saved]);
  await page.context().setOffline(true);
  await page.reload();
  await expect(titles(page)).toHaveText([unsaved, saved]);
  const rows = recent(page).getByRole("listitem");
  await expect(rows.first()).toContainText("需要連線");
  await expect(rows.last()).not.toContainText("需要連線");
  await expect(box(page)).toBeDisabled();
  await page.context().setOffline(false);
  await expect(box(page)).toBeEnabled();

  await signOut(page);
  await newMember(page, "next");
  await expect(page.getByText("還沒有開過版本")).toBeVisible();
  await page.context().setOffline(true);
  await page.reload();
  await expect(box(page)).toBeDisabled();
  await expect(page.getByText(unsaved)).toHaveCount(0);
  await expect(page.getByText(saved)).toHaveCount(0);
  await page.context().setOffline(false);
});

test("lists nothing of a member whose session expired to the next member of the device", async ({
  page,
}: WithPage) => {
  test.setTimeout(90_000);
  await newMember(page, "expired");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const title = `E2E recent expired ${Date.now()}`;
  const [{ id }] = (await createVersions(page, [title])) as [Created];
  await open(page, `/versions/${id}`);
  await page.goto("/");
  await expect(titles(page)).toHaveText([title]);

  await page.context().clearCookies();
  const email = `e2e-recent-after-${Date.now()}@selah.test`;
  await setPassword(page, setupLink(email));
  await page.goto("/settings");
  await signIn(page, email);
  await expect(
    page.getByRole("heading", { level: 1, name: "個人設定" }),
  ).toBeVisible();
  await page.context().setOffline(true);
  await page.goto("/");
  await expect(recent(page).getByRole("alert")).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
  await page.context().setOffline(false);
});

test("moves nothing in view when 20 recent versions load", async ({
  page,
}: WithPage) => {
  test.setTimeout(60_000);
  await newMember(page, "shift");
  const versions = await createVersions(
    page,
    Array.from({ length: 20 }, (_, index) => `E2E shift ${index}`),
  );
  for (const { id } of versions)
    expect((await page.request.put(`${api}/${id}`)).status()).toBe(204);
  await page.setViewportSize({ width: 412, height: 823 });
  await page.addInitScript(() => {
    const shifts: number[] = [];
    Object.assign(window, { shifts });
    new PerformanceObserver(
      (list: Readonly<Pick<PerformanceObserverEntryList, "getEntries">>) => {
        for (const entry of list.getEntries())
          shifts.push((entry as PerformanceEntry & { value: number }).value);
      },
    ).observe({ type: "layout-shift", buffered: true });
  });
  // The list arrives after the page has painted, as it does on a slow connection.
  await page.route(`**${api}`, async (route: Readonly<Route>) => {
    await page.getByText("正在載入最近開過的版本…").waitFor();
    await route.continue();
  });

  await page.goto("/");
  await expect(titles(page)).toHaveCount(20);
  const total = await page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    return (window as unknown as { shifts: number[] }).shifts.reduce(
      (sum, shift) => sum + shift,
      0,
    );
  });
  expect(total).toBeLessThanOrEqual(0.1);
});

for (const width of [640, 768, 1200])
  test(`fits the home page in ${width} px`, async ({ page }: WithPage) => {
    await newMember(page, `width-${width}`);
    for (const { id } of await createVersions(page, threeTitles()))
      await page.request.put(`${api}/${id}`);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(titles(page)).toHaveCount(3);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: test.info().outputPath(`home-${width}.png`),
      fullPage: true,
    });
  });
