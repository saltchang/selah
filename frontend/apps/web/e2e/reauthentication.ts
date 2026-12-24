import type { Page } from "@playwright/test";
import { password } from "./admin";

export const verification = (page: Page) =>
  page.getByRole("dialog", { name: "驗證你的身分" });

export const verifyWithPassword = async (
  page: Page,
  typed = password,
  code?: string,
) => {
  const dialog = verification(page);
  await dialog.getByLabel(/^密碼/u).fill(typed);
  if (code !== undefined)
    await dialog.getByRole("textbox", { name: "TOTP 碼" }).fill(code);
  await dialog.getByRole("button", { name: "驗證", exact: true }).click();
};
