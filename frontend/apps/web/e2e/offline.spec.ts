import { expect, test, type Page } from "@playwright/test";
import { revokeSessions, setPassword, setupLink, signIn } from "./admin";
import {
  createWorkWithScore as createScoredWork,
  describeVersion,
  musicXml,
  onlyVersion,
  scorePages,
  uploadScore,
  workOf,
} from "./fields";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

/** Opens the list of all the works, which also shows what the device keeps. */
const openAllWorks = async (page: Page) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "載入更多" })).toBeVisible();
};

/** Creates a work with a PDF score file on the page, and resolves once the service worker keeps the app shell. */
const createWorkWithScore = async (page: Page, title: string) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  return createScoredWork(page, title);
};

/** Saves a new work on the device, and opens the list of all the works. */
const saveToDevice = async (page: Page, title: string) => {
  const created = await createWorkWithScore(page, title);
  await created.getByRole("button", { name: `把「${title}」存到裝置` }).click();
  await expect(created.getByText(`已把「${title}」存到裝置。`)).toBeVisible();
  await openAllWorks(page);
};

// The number of works and score files in the device's offline storage.
const storedOnDevice = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const request = indexedDB.open("selah-offline", 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const tx = request.result.transaction(
            ["works", "score-files"],
            "readonly",
          );
          const works = tx.objectStore("works").count();
          const files = tx.objectStore("score-files").count();
          tx.oncomplete = () => {
            request.result.close();
            resolve(works.result + files.result);
          };
        };
      }),
  );

const savedOnDevice = (page: Page) =>
  page.getByRole("region", { name: "已存到裝置" });

// Each browser signs in with its own email, because `selah create-admin` ends every session of its email.
const signInAsNewMember = async (page: Page, name: string) => {
  const email = `e2e-offline-${name}-${test.info().project.name}@selah.test`;
  await setPassword(page, setupLink(email));
  await signIn(page, email);
  await expect(
    page.getByRole("heading", { level: 1, name: "作品" }),
  ).toBeVisible();
  return email;
};

test("opens a saved work and its PDF score file offline", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E offline ${Date.now()}`;
  await saveToDevice(page, title);

  await page.context().setOffline(true);
  await page.reload();

  const saved = savedOnDevice(page);
  await saved.getByRole("button", { name: `「${title}」已存的樂譜` }).click();
  await saved.getByRole("link", { name: "打開樂譜：五線譜" }).click();
  const drawing = page.getByRole("img", { name: "第 1 頁" });
  await expect(drawing).toBeVisible();
  // The service worker serves the fonts from the app shell, so the page keeps its look offline.
  const loaded = await page.evaluate(async () =>
    (await document.fonts.load('1em "Noto Sans TC Variable"', "作品")).map(
      ({ status }: Readonly<Pick<FontFace, "status">>) => status,
    ),
  );
  expect(loaded).toContain("loaded");
  await page.context().setOffline(false);
});

test("switches the score type of a saved work offline, and says which downloads need a connection", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E offline score types ${Date.now()}`;
  const created = await createWorkWithScore(page, title);
  const { id } = await onlyVersion(
    page,
    await workOf(created.getByRole("link", { name: title })),
  );
  await uploadScore(page, id, "chord", scorePages(2));
  await uploadScore(page, id, "chord", musicXml);
  await created.getByRole("button", { name: `把「${title}」存到裝置` }).click();
  await expect(created.getByText(`已把「${title}」存到裝置。`)).toBeVisible();

  await page.context().setOffline(true);
  await page.goto(`/versions/${id}/score`);
  await expect(page.getByRole("img", { name: "第 1 頁" })).toBeVisible();
  await page.getByRole("tab", { name: "和弦譜" }).click();

  await expect(
    page.locator("span", { hasText: "第 1 頁，共 2 頁" }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: "第 1 頁" })).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "MUSICXML" }),
  ).toContainText("需要連線");
  await page.context().setOffline(false);
});

test("shows the score of a saved work within 2 seconds when service mode starts offline", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E offline service ${Date.now()}`;
  const created = await createWorkWithScore(page, title);
  const { id } = await onlyVersion(
    page,
    await workOf(created.getByRole("link", { name: title })),
  );
  await created.getByRole("button", { name: `把「${title}」存到裝置` }).click();
  await expect(created.getByText(`已把「${title}」存到裝置。`)).toBeVisible();
  await page.context().setOffline(true);
  const drawing = page.getByRole("img", { name: "第 1 頁" });

  await page.goto(`/versions/${id}/score`);
  await expect(drawing).toBeVisible();
  await page.getByRole("button", { name: "服事模式" }).click();
  await page.waitForURL(/\/service/u);
  await expect(drawing).toBeVisible({ timeout: 2000 });
  await page.context().setOffline(false);
});

test("opens the detail of a saved work offline, without its background and without editing", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E offline detail ${Date.now()}`;
  await saveToDevice(page, title);
  await savedOnDevice(page).getByRole("link", { name: title }).click();
  const panel = page.getByRole("dialog", { name: title, exact: true });
  await expect(
    panel.getByRole("button", { name: "編輯", exact: true }),
  ).toBeEnabled();

  await page.context().setOffline(true);
  await expect(
    panel.getByRole("button", { name: "編輯", exact: true }),
  ).toBeDisabled();
  await page.reload();

  await expect(panel.getByText("背景說明需要連線。")).toBeVisible();
  await expect(panel.getByText("詮釋說明需要連線。")).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "編輯", exact: true, disabled: false }),
  ).toHaveCount(0);

  await panel.getByRole("link", { name: /^編號 \d+$/u }).click();
  const version = page.getByRole("dialog", { name: `${title}，編號` });
  await expect(version.getByText("翻譯版本", { exact: true })).toBeVisible();
  await expect(
    version.getByRole("link", { name: "打開樂譜：五線譜" }),
  ).toBeVisible();
  await expect(
    version.getByRole("button", { name: "編輯", exact: true, disabled: false }),
  ).toHaveCount(0);
  await expect(
    page.getByText("目前離線。連線後才能修改作品與版本。"),
  ).toBeVisible();
  await page.goBack();
  await expect(panel.getByText("背景說明需要連線。")).toBeVisible();
  await page.context().setOffline(false);

  await expect(
    panel.getByRole("button", { name: "編輯", exact: true }),
  ).toBeEnabled();
  await expect(panel.getByText("背景說明需要連線。")).toHaveCount(0);
});

test("shows the lyrics of a saved version offline", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E offline lyrics ${Date.now()}`;
  const created = await createWorkWithScore(page, title);
  const version = await describeVersion(
    page,
    await workOf(created.getByRole("link", { name: title })),
    { lyrics: [{ kind: "verse", label: "V1", text: "雨停以後，窗邊還有歌" }] },
  );
  await created.getByRole("button", { name: `把「${title}」存到裝置` }).click();
  await expect(created.getByText(`已把「${title}」存到裝置。`)).toBeVisible();

  await page.context().setOffline(true);
  await page.goto(`${version}/lyrics`);

  await expect(page.getByRole("group", { name: "V1 · 主歌" })).toContainText(
    "雨停以後，窗邊還有歌",
  );
  await page.context().setOffline(false);
});

test("keeps the side panel open when the connection returns after the member had scrolled the list", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E offline scroll ${Date.now()}`;
  await saveToDevice(page, title);
  // Not as far as the end: the page is shorter after the reload, and the client restores only a position that it has.
  await page.evaluate(() => scrollTo(0, 1500));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(1500);

  await page.context().setOffline(true);
  await page.reload();
  await savedOnDevice(page).getByRole("link", { name: title }).click();
  const panel = page.getByRole("dialog", { name: title });
  await expect(panel.getByText("背景說明需要連線。")).toBeVisible();
  const scrolled = await page.evaluate(() => scrollY);
  await page.context().setOffline(false);

  await expect(
    panel.getByRole("button", { name: "編輯", exact: true }),
  ).toBeEnabled();
  // The list under the panel is long again. A scroll of the page now would close the panel once it has finished opening.
  await expect(
    page.getByRole("button", { name: "載入更多", includeHidden: true }),
  ).toBeAttached();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => scrollY)).toBe(scrolled);
  await expect(panel).toBeVisible();
});

test("says that a work is not available offline when the device cannot store it", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await page.addInitScript(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException("The quota is exceeded.", "QuotaExceededError");
    };
  });
  const title = `E2E not offline ${Date.now()}`;
  const created = await createWorkWithScore(page, title);

  await created.getByRole("button", { name: `把「${title}」存到裝置` }).click();

  await expect(created.getByRole("alert")).toHaveText(
    `「${title}」無法離線使用。`,
  );
  await openAllWorks(page);
  await expect(
    savedOnDevice(page).getByText(title, { exact: true }),
  ).toHaveCount(0);
});

test.describe("deleting the offline storage", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("deletes the offline storage when the member signs out", async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    await page.goto("/");
    const email = await signInAsNewMember(page, "sign-out");
    const title = `E2E signed out ${Date.now()}`;
    await saveToDevice(page, title);
    expect(await storedOnDevice(page)).toBeGreaterThan(0);

    await page.getByRole("button", { name: "登出" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "登入" }),
    ).toBeVisible();
    expect(await storedOnDevice(page)).toBe(0);
    await signIn(page, email);
    await expect(
      page.getByRole("heading", { level: 1, name: "作品" }),
    ).toBeVisible();
    await expect(savedOnDevice(page)).toHaveCount(0);
  });

  test("deletes the offline storage when the device next connects after the server revoked its session", async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    await page.goto("/");
    const email = await signInAsNewMember(page, "revoked");
    const title = `E2E revoked ${Date.now()}`;
    await saveToDevice(page, title);
    expect(await storedOnDevice(page)).toBeGreaterThan(0);

    revokeSessions(email);
    await page.reload();

    await expect(
      page.getByRole("heading", { level: 1, name: "登入" }),
    ).toBeVisible();
    await expect.poll(() => storedOnDevice(page)).toBe(0);
    await signIn(page, email);
    await expect(
      page.getByRole("heading", { level: 1, name: "作品" }),
    ).toBeVisible();
    await expect(savedOnDevice(page)).toHaveCount(0);
  });
});
