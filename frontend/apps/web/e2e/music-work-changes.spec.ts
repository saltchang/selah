import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type Page,
  type Response,
  type Route,
} from "@playwright/test";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

interface MusicWorkPage {
  readonly items: readonly { readonly title: string }[];
  readonly next_cursor: string | null;
}

const listedTitles = async (
  page: Page,
  cursor: string | null = null,
): Promise<readonly string[]> => {
  const query = cursor === null ? "" : `?cursor=${cursor}`;
  const list = (await (
    await page.request.get(`/api/v1/music-works${query}`)
  ).json()) as MusicWorkPage;
  const titles = list.items.map(({ title }) => title);
  return list.next_cursor === null
    ? titles
    : [...titles, ...(await listedTitles(page, list.next_cursor))];
};

/** Creates a work on the list page. Resolves to its region and its ID. */
const createWork = async (page: Page, title: string) => {
  await page.goto("/");
  await page
    .getByRole("form", { name: "新增作品" })
    .getByLabel("標題")
    .fill(title);
  // The page lists the works with a GET to the same URL, and that GET can still be loading.
  const response = page.waitForResponse(
    (candidate: Readonly<Response>) =>
      candidate.request().method() === "POST" &&
      new URL(candidate.url()).pathname === "/api/v1/music-works",
  );
  await page.getByRole("button", { name: "新增", exact: true }).click();
  const { id } = (await (await response).json()) as { readonly id: string };
  return {
    id,
    created: page.getByRole("region", { name: "在這個頁面新增的作品" }),
  };
};

const expectAccessible = async (page: Page) =>
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);

test("creates a music work and changes its details in the side panel", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E work ${Date.now()}`;
  const { id, created } = await createWork(page, title);
  await expect(page.getByRole("status")).toHaveText(`已新增「${title}」。`);

  await created.getByRole("link", { name: title }).click();
  const panel = page.getByRole("dialog", { name: title });
  await panel.getByRole("button", { name: "編輯", exact: true }).click();
  await panel
    .getByRole("textbox", { name: "標題", exact: true })
    .fill(`${title} renamed`);
  await panel.getByLabel("副標題").fill("E2E subtitle");
  await panel.getByLabel("年份").fill("1779");
  await panel
    .getByLabel("背景說明")
    .fill("<b>First</b> paragraph.\n\nSecond paragraph.");
  await expectAccessible(page);
  await panel.getByRole("button", { name: "儲存" }).click();

  const renamed = page.getByRole("dialog", { name: `${title} renamed` });
  await expect(renamed.getByText("E2E subtitle")).toBeVisible();
  await expect(renamed.getByText("1779")).toBeVisible();
  await expect(
    renamed.getByText("<b>First</b> paragraph. Second paragraph."),
  ).toBeVisible();
  await expectAccessible(page);

  await renamed.getByRole("button", { name: "關閉" }).click();
  await expect(created.getByRole("listitem")).toContainText(
    `${title} renamed · 1 個版本`,
  );
  // The new work is on the last of about 100 pages, so the test reads the list through the API the page uses.
  const titles = await listedTitles(page);
  expect(titles).toContain(`${title} renamed`);
  expect(titles).not.toContain(title);

  await page.goto(`/works/${id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: `${title} renamed` }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("reads back a created work that someone else changed first (#15)", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E stale work ${Date.now()}`;
  const { id, created } = await createWork(page, title);
  await created.getByRole("link", { name: title }).click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "編輯", exact: true }).click();
  const theirs = await page.request.patch(`/api/v1/music-works/${id}`, {
    headers: {
      "Content-Type": "application/merge-patch+json",
      "If-Match": '"1"',
    },
    data: { title: `${title} theirs` },
  });
  expect(theirs.status()).toBe(200);

  await panel
    .getByRole("textbox", { name: "標題", exact: true })
    .fill(`${title} mine`);
  await panel.getByRole("button", { name: "儲存" }).click();
  await expect(panel.getByRole("alert")).toContainText("這件作品已被修改");
  await expect(panel.getByRole("button", { name: "儲存" })).toBeDisabled();
  await panel.getByRole("button", { name: "重新載入" }).click();
  await expect(
    panel.getByRole("heading", { level: 1, name: `${title} theirs` }),
  ).toBeVisible();

  await panel.getByRole("button", { name: "編輯", exact: true }).click();
  await panel
    .getByRole("textbox", { name: "標題", exact: true })
    .fill(`${title} mine`);
  await panel.getByRole("button", { name: "儲存" }).click();
  await expect(
    panel.getByRole("heading", { level: 1, name: `${title} mine` }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "關閉" }).click();
  await expect(created.getByRole("listitem")).toContainText(
    `${title} mine · 1 個版本`,
  );
});

test.describe("with animations", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("moves the focus into the side panel, and back to the title when it closes", async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    const title = `E2E focus ${Date.now()}`;
    const { created } = await createWork(page, title);
    const link = created.getByRole("link", { name: title });
    const panel = page.getByRole("dialog", { name: title });

    await link.press("Enter");
    await expect(panel).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(link).toBeFocused();

    await page.goForward();
    await expect(panel).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(link).toBeFocused();
  });

  test("returns the focus to the reason when the member stays after a failed save (#110)", async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    const title = `E2E failed save ${Date.now()}`;
    const { id, created } = await createWork(page, title);
    await created.getByRole("link", { name: title }).click();
    const panel = page.getByRole("dialog", { name: title });
    const edit = panel.getByRole("button", { name: "編輯", exact: true });
    // A click scrolls to a button outside the screen, and a scroll while the panel slides in closes the panel.
    await expect(edit).toBeInViewport({ ratio: 1 });
    await edit.click();
    await panel.getByLabel("年份").fill("1779");
    const { promise: left, resolve: leave } = Promise.withResolvers<null>();
    await page.route(
      `**/api/v1/music-works/${id}`,
      async (route: Readonly<Route>) => {
        await left;
        await route.abort();
      },
    );

    await panel.getByRole("button", { name: "儲存" }).press("Enter");
    await expect(panel.getByText("正在儲存…")).toBeVisible();
    await page.goBack();
    leave(null);
    const question = page.getByRole("alertdialog", { name: "放棄修改？" });
    await question.getByRole("button", { name: "繼續編輯" }).click();
    await expect(question).toHaveCount(0);

    await expect(
      panel.locator(":focus").getByText("無法連上 selah。"),
    ).toBeVisible();
    await expect(panel.getByLabel("年份")).toHaveValue("1779");
    await page.keyboard.press("Escape");
    await expect(question).toBeVisible();
  });
});
