import { expect, type Locator, type Page } from "@playwright/test";

export const scorePdf = new URL("scores/jbig2-jpx.pdf", import.meta.url)
  .pathname;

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

const post = async (
  page: Page,
  path: string,
  data: object,
): Promise<string> => {
  const created = await page.request.post(path, { data });
  expect(created.status()).toBe(201);
  return ((await created.json()) as { readonly id: string }).id;
};

/** Creates a work through the API. Resolves to its ID. */
export const createWork = (page: Page, title: string): Promise<string> =>
  post(page, "/api/v1/music-works", { title });

/**
 * Creates a work and opens a list that has only this work: the works with its theme. In the list of all the works, a
 * new work is on the last page. Resolves to the region of the list and the ID of the work.
 */
export const createListedWork = async (page: Page, title: string) => {
  const id = await createWork(page, title);
  const theme = crypto.randomUUID();
  await post(page, `/api/v1/music-works/${id}/themes`, { name: theme });
  await page.goto(`/search?theme=${theme}`);
  const list = page.getByRole("region", { name: "作品", exact: true });
  await expect(list.getByRole("link", { name: title })).toBeVisible();
  return { id, list };
};

/** Creates a listed work and uploads a PDF score file to it. Resolves to the region of the list. */
export const createWorkWithScore = async (page: Page, title: string) => {
  const { list } = await createListedWork(page, title);
  await list.getByRole("button", { name: `「${title}」的樂譜` }).click();
  const form = list.getByRole("form", { name: "上傳 PDF 樂譜檔" });
  await choose(page, form, "譜種", "五線譜");
  await attach(page, form, scorePdf);
  await form.getByRole("button", { name: "上傳" }).click();
  await expect(form.getByRole("status")).toHaveText("已上傳五線譜。");
  return list;
};

/** Creates a work with a score and opens its version in the side panel. Resolves to the panel. */
export const openNewVersion = async (page: Page, title: string) => {
  const list = await createWorkWithScore(page, title);
  await list.getByRole("link", { name: title }).click();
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
