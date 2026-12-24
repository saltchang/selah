import { readFileSync } from "node:fs";

import { expect, type Locator, type Page } from "@playwright/test";

export const scorePdf = new URL("scores/jbig2-jpx.pdf", import.meta.url)
  .pathname;

// The content of these files is text where each character is one byte.
export const musicXml =
  '<?xml version="1.0"?><score-partwise version="4.0"><part-list/></score-partwise>';
export const mxl = readFileSync(
  new URL("scores/score.mxl", import.meta.url),
  "latin1",
);
export const midi = "MThd\0\0\0\x06\0\0\0\x01\0\x60MTrk\0\0\0\x04\0\xff\x2f\0";

/** A PDF of `count` pages, where page n has n black bars. */
export const scorePages = (count: number): string => {
  const pages = Array.from({ length: count }, (_, index) => index);
  const bars = (page: number) =>
    pages
      .slice(0, page + 1)
      .map((bar) => `50 ${700 - bar * 60} 495 20 re f`)
      .join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${count} /Kids [${pages.map((page) => `${3 + page * 2} 0 R`).join(" ")}] >>`,
    ...pages.flatMap((page) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${4 + page * 2} 0 R >>`,
      `<< /Length ${bars(page).length} >>\nstream\n${bars(page)}\nendstream`,
    ]),
  ].map((body, index) => `${index + 1} 0 obj\n${body}\nendobj\n`);
  const head = "%PDF-1.7\n";
  const offsets = objects.map(
    (_, index) => (head + objects.slice(0, index).join("")).length,
  );
  const body = head + objects.join("");
  const rows = offsets.map(
    (offset) => `${String(offset).padStart(10, "0")} 00000 n \n`,
  );
  const size = objects.length + 1;
  return `${body}xref\n0 ${size}\n0000000000 65535 f \n${rows.join("")}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`;
};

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
  await form.getByRole("button", { name: "選擇檔案" }).click();
  await (
    await chooser
  ).setFiles(
    typeof file === "string"
      ? file
      : { ...file, buffer: Buffer.from(file.text, "latin1") },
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

/** Adds a version to the work through the API. Resolves to its ID. */
export const createVersion = (
  page: Page,
  workId: string,
  data: object = {},
): Promise<string> =>
  post(page, `/api/v1/music-works/${workId}/versions`, data);

/**
 * Creates a work and opens a list that has only this work: the search results with its theme. In the list of all the
 * works, a new work is on the last page. Resolves to the main part of the page and the ID of the work.
 */
export const createListedWork = async (page: Page, title: string) => {
  const id = await createWork(page, title);
  const theme = crypto.randomUUID();
  await post(page, `/api/v1/music-works/${id}/themes`, { name: theme });
  await page.goto(`/search?theme=${theme}`);
  const list = page.getByRole("main");
  await expect(list.getByRole("link", { name: title })).toBeVisible();
  return { id, list };
};

/** Creates a listed work and uploads a PDF score file to it. Resolves to the main part of the page. */
export const createWorkWithScore = async (page: Page, title: string) => {
  const { list } = await createListedWork(page, title);
  await list.getByRole("button", { name: `「${title}」的樂譜` }).click();
  const form = list.getByRole("form", { name: "上傳樂譜檔" });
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

type ApiVersion = Readonly<{
  id: string;
  catalog_number: number;
  revision: number;
}>;

/** The only version of a work, from the API. */
export const onlyVersion = async (
  page: Page,
  workId: string,
): Promise<ApiVersion> => {
  const found = await page.request.get(
    `/api/v1/music-works/${workId}/versions`,
  );
  const { items } = (await found.json()) as { items: readonly ApiVersion[] };
  const [version] = items;
  if (version === undefined) throw new Error(`no version of ${workId}`);
  return version;
};

/** Uploads a score file through the API. */
export const uploadScore = async (
  page: Page,
  versionId: string,
  scoreType: string,
  content: string,
) => {
  const uploaded = await page.request.put(
    `/api/v1/versions/${versionId}/score-files/${scoreType}`,
    { data: Buffer.from(content, "latin1") },
  );
  expect(uploaded.status()).toBe(200);
};

/** The ID of the work that the link opens. */
export const workOf = async (link: Readonly<Pick<Locator, "getAttribute">>) =>
  (await link.getAttribute("href"))?.split("/").at(-1) ?? "";

/** Changes the only version of the work through the API. Resolves to the path of the version. */
export const describeVersion = async (
  page: Page,
  workId: string,
  change: Readonly<Record<string, unknown>>,
): Promise<string> => {
  const version = await onlyVersion(page, workId);
  const changed = await page.request.patch(`/api/v1/versions/${version.id}`, {
    headers: {
      "Content-Type": "application/merge-patch+json",
      "If-Match": `"${version.revision}"`,
    },
    data: change,
  });
  expect(changed.status()).toBe(200);
  return `/versions/${version.id}`;
};
