import { expect, type Page } from "@playwright/test";

/** Invites the email as the administrator who is signed in to the page. Resolves to the path of a new invitation link. */
export const invitationPath = async (
  page: Page,
  email: string,
  role = "viewer",
): Promise<string> => {
  const invited = await page.request.post("/api/v1/invitations", {
    data: { email, role },
  });
  expect(invited.status()).toBe(201);
  const { id } = (await invited.json()) as { readonly id: string };
  const link = await page.request.post(`/api/v1/invitations/${id}/link`);
  expect(link.status()).toBe(201);
  const { token } = (await link.json()) as { readonly token: string };
  return `/invitation#token=${token}`;
};

/** The row of a member, who can be on a later page of the list. */
export const memberRow = async (page: Page, email: string) => {
  const list = page.getByRole("region", { name: "成員", exact: true });
  const found = list.getByRole("row").filter({ hasText: email });
  const more = list.getByRole("button", { name: "載入更多" });
  await expect(async () => {
    if (!(await found.isVisible())) await more.click({ timeout: 1000 });
    await expect(found).toBeVisible({ timeout: 1000 });
  }).toPass();
  return found;
};
