import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { choose, createWorkWithScore } from "./fields";

// Playwright scrolls to an element before it clicks, and a scroll while the side panel slides in closes the panel.
test.use({ contextOptions: { reducedMotion: "reduce" } });

const expectAccessible = async (page: Page) =>
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations,
  ).toEqual([]);

/** Creates a work with a score and opens its version in the side panel. Resolves to the panel. */
const openNewVersion = async (page: Page, title: string) => {
  await page.goto("/");
  const created = await createWorkWithScore(page, title);
  await created.getByRole("link", { name: title }).click();
  await page
    .getByRole("dialog", { name: title, exact: true })
    .getByRole("link", { name: /^編號 \d+$/u })
    .click();
  const panel = page.getByRole("dialog", { name: `${title}，編號` });
  await expect(
    panel.getByRole("button", { name: "編輯", exact: true }),
  ).toBeVisible();
  return panel;
};

// Above the numbers that the server gives to new versions during the tests.
const unusedNumber = () => 1_000_000_000 + (Date.now() % 1_000_000_000);

test("opens a version from its work, changes each field and shows it as a full page", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E version ${Date.now()}`;
  const number = unusedNumber();
  const panel = await openNewVersion(page, title);
  const { pathname } = new URL(page.url());
  expect(pathname).toMatch(/^\/versions\//u);
  await panel.getByRole("button", { name: "打開樂譜：五線譜" }).click();
  await expect(panel.getByRole("img", { name: "第 1 頁" })).toBeVisible();

  await panel.getByRole("button", { name: "編輯", exact: true }).click();
  await expect(panel.getByLabel("編號")).toBeFocused();
  await panel.getByLabel("編號").fill(String(number));
  await choose(page, panel, "版本類型", "編曲版本");
  await choose(page, panel, "語言", "閩南語");
  await panel.getByRole("textbox", { name: "調", exact: true }).fill("F#m");
  await panel.getByLabel("拍號").fill("6/8");
  await panel.getByLabel("BPM").fill("96");
  await panel.getByLabel("版權聲明").fill("E2E notice");
  await expectAccessible(page);
  await panel.getByRole("button", { name: "儲存" }).click();

  const saved = [String(number), "編曲版本", "閩南語", "F♯m", "6/8", "96"];
  for (const value of saved)
    await expect(
      panel.getByRole("definition").getByText(value, { exact: true }),
    ).toBeVisible();
  await expect(panel.getByText("E2E notice")).toBeVisible();
  await expectAccessible(page);

  await page.goBack();
  const work = page.getByRole("dialog", { name: title, exact: true });
  await expect(
    work
      .getByRole("region", { name: "編曲版本" })
      .getByRole("link", { name: `編號 ${number}` }),
  ).toBeVisible();

  const tab = await page.context().newPage();
  await tab.goto(pathname);
  await expect(
    tab.getByRole("heading", { level: 1, name: title }),
  ).toBeVisible();
  await expect(tab.getByRole("dialog")).toHaveCount(0);
  for (const value of saved)
    await expect(
      tab.getByRole("definition").getByText(value, { exact: true }),
    ).toBeVisible();
});

test("closes the version and its work together, and returns the focus to the list", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const title = `E2E version close ${Date.now()}`;
  await openNewVersion(page, title);

  await page.keyboard.press("Escape");

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL("/");
  await expect(
    page
      .getByRole("region", { name: "在這個頁面新增的作品" })
      .getByRole("link", { name: title }),
  ).toBeFocused();
});

test("refuses a number of another version and invalid values beside the fields", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const panel = await openNewVersion(page, `E2E version refused ${Date.now()}`);
  await panel.getByRole("button", { name: "編輯", exact: true }).click();
  await panel.getByLabel("編號").fill("1");
  await panel.getByLabel("BPM").fill("19");
  await panel.getByRole("button", { name: "儲存" }).click();
  await expect(panel.getByText("請輸入 20 到 400 的整數。")).toBeVisible();
  await expect(panel.getByLabel("BPM")).toBeFocused();

  await panel.getByLabel("BPM").fill("20");
  await panel.getByRole("button", { name: "儲存" }).click();
  await expect(panel.getByText("另一個版本已使用這個編號。")).toBeVisible();
  await expect(panel.getByLabel("編號")).toBeFocused();
});

test("asks the member to reload a version that another tab saved first", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const panel = await openNewVersion(page, `E2E version stale ${Date.now()}`);
  await panel.getByRole("button", { name: "編輯", exact: true }).click();
  await panel.getByLabel("BPM").fill("80");

  const other = await page.context().newPage();
  await other.goto(new URL(page.url()).pathname);
  await other.getByRole("button", { name: "編輯", exact: true }).click();
  await other.getByLabel("BPM").fill("99");
  await other.getByRole("button", { name: "儲存" }).click();
  await expect(
    other.getByRole("definition").getByText("99", { exact: true }),
  ).toBeVisible();

  await panel.getByRole("button", { name: "儲存" }).click();
  await expect(panel.getByRole("alert")).toContainText("這個版本已被修改");
  await panel.getByRole("button", { name: "重新載入" }).click();
  await expect(
    panel.getByRole("definition").getByText("99", { exact: true }),
  ).toBeVisible();
});
