import { expect, type Locator, type Page } from "@playwright/test";

const scorePdf = new URL("scores/jbig2-jpx.pdf", import.meta.url).pathname;

/** Picks an option of a Select of @selah/ui: it opens the list, then presses the option. */
export const choose = async (
  page: Page,
  scope: Readonly<Pick<Locator, "getByRole">>,
  label: string,
  option: string,
) => {
  await scope.getByRole("button", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
};

/** Attaches files to the DropZone of the upload form through the file chooser, as a member does. */
export const attach = async (
  page: Page,
  form: Readonly<Pick<Locator, "getByRole">>,
  file: string | Readonly<{ name: string; mimeType: string; text: string }>,
) => {
  const chooser = page.waitForEvent("filechooser");
  await form.getByRole("button", { name: "選擇 PDF 檔" }).click();
  await (
    await chooser
  ).setFiles(
    typeof file === "string"
      ? file
      : { ...file, buffer: Buffer.from(file.text) },
  );
};

/** Creates a work on the open list page and uploads a PDF score file to it. Resolves to the region of the new work. */
export const createWorkWithScore = async (page: Page, title: string) => {
  await page
    .getByRole("form", { name: "新增作品" })
    .getByLabel("標題")
    .fill(title);
  await page.getByRole("button", { name: "新增", exact: true }).click();
  const created = page.getByRole("region", { name: "在這個頁面新增的作品" });
  await created.getByRole("button", { name: `「${title}」的樂譜` }).click();
  const form = created.getByRole("form", { name: "上傳 PDF 樂譜檔" });
  await choose(page, form, "譜種", "五線譜");
  await attach(page, form, scorePdf);
  await form.getByRole("button", { name: "上傳" }).click();
  await expect(form.getByRole("status")).toHaveText("已上傳五線譜。");
  return created;
};

/** Creates a work with a score and opens its version in the side panel. Resolves to the panel. */
export const openNewVersion = async (page: Page, title: string) => {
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

/** Changes the only version of the work that the link opens, through the API. Resolves to the path of the version. */
export const describeVersion = async (
  page: Page,
  work: Readonly<Pick<Locator, "getAttribute">>,
  change: Readonly<Record<string, unknown>>,
): Promise<string> => {
  const id = (await work.getAttribute("href"))?.split("/").at(-1) ?? "";
  const versions = await page.request.get(`/api/v1/music-works/${id}/versions`);
  const { items } = (await versions.json()) as {
    items: readonly Readonly<{ id: string; revision: number }>[];
  };
  const [version] = items;
  const changed = await page.request.patch(`/api/v1/versions/${version?.id}`, {
    headers: {
      "Content-Type": "application/merge-patch+json",
      "If-Match": `"${version?.revision}"`,
    },
    data: change,
  });
  expect(changed.status()).toBe(200);
  return `/versions/${version?.id}`;
};
