import { expect, type Page } from "@playwright/test";

// The default is the Mailpit that `deploy/compose.mailpit.yaml` adds to the reference deployment.
const mailpit = process.env["SELAH_MAILPIT_URL"] ?? "http://127.0.0.1:8025";

const search = (to: string) =>
  `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`;

interface Found {
  readonly messages: readonly Readonly<{ ID: string }>[];
}

/** Deletes the mails that the test SMTP server holds for this address. */
export const clearMail = async (page: Page, to: string): Promise<void> => {
  await page.request.delete(search(to));
};

const found = async (page: Page, to: string): Promise<Found> =>
  (await (await page.request.get(search(to))).json()) as Found;

/** The number of mails that the test SMTP server holds for this address. */
export const mailCount = async (page: Page, to: string): Promise<number> =>
  (await found(page, to)).messages.length;

/** The sign-in link in the latest mail to this address, once the mail arrives. */
export const signInLinkMailedTo = async (
  page: Page,
  to: string,
): Promise<string> => {
  let latest = "";
  await expect
    .poll(async () => {
      latest = (await found(page, to)).messages[0]?.ID ?? "";
      return latest;
    })
    .not.toBe("");
  const message = (await (
    await page.request.get(`${mailpit}/api/v1/message/${latest}`)
  ).json()) as Readonly<{ Text: string }>;
  return /\S+\/sign-in-link#token=[0-9a-f]{64}/u.exec(message.Text)?.[0] ?? "";
};
