import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Response } from "@playwright/test";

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

test("creates a music work and changes its title", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E work ${Date.now()}`;
  await page.goto("/");

  await page
    .getByRole("form", { name: "新增作品" })
    .getByLabel("標題")
    .fill(title);
  await page.getByRole("button", { name: "新增", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText(`已新增「${title}」。`);

  const created = page.getByRole("region", { name: "在這個頁面新增的作品" });
  await created.getByRole("button", { name: `修改「${title}」` }).click();
  const edit = created.getByRole("form", { name: `修改「${title}」` });
  await edit.getByLabel("標題").fill(`${title} renamed`);
  const violations = (
    await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze()
  ).violations;
  expect(violations).toEqual([]);
  await edit.getByRole("button", { name: "儲存" }).click();

  await expect(created.getByRole("listitem")).toContainText(
    `${title} renamed · 1 個版本`,
  );
  // The new work is on the last of about 100 pages, so the test reads the list through the API the page uses.
  const titles = await listedTitles(page);
  expect(titles).toContain(`${title} renamed`);
  expect(titles).not.toContain(title);
});

test("reads back a created work that someone else changed first (#15)", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E stale work ${Date.now()}`;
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
  const theirs = await page.request.patch(`/api/v1/music-works/${id}`, {
    headers: {
      "Content-Type": "application/merge-patch+json",
      "If-Match": '"1"',
    },
    data: { title: `${title} theirs` },
  });
  expect(theirs.status()).toBe(200);

  const created = page.getByRole("region", { name: "在這個頁面新增的作品" });
  await created.getByRole("button", { name: `修改「${title}」` }).click();
  const edit = created.getByRole("form", { name: `修改「${title}」` });
  await edit.getByLabel("標題").fill(`${title} mine`);
  await edit.getByRole("button", { name: "儲存" }).click();

  await expect(created.getByRole("alert")).toHaveText(
    "其他人在這段時間修改了它。頁面已顯示他們的修改，請再試一次。",
  );
  await expect(created.getByRole("listitem")).toContainText(
    `${title} theirs · 1 個版本`,
  );
  await created.getByRole("button", { name: "儲存" }).click();
  await expect(created.getByRole("listitem")).toContainText(
    `${title} mine · 1 個版本`,
  );
});
