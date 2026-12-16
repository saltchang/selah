import type { Locator, Page } from "@playwright/test";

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
