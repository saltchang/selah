import { expect, test, type Page } from "@playwright/test";
import { setPassword, setupLink, signIn } from "./admin";
import { allowAndTrade, appSignInRequest } from "./app";
import { clearMail, mailCount, signInLinkMailedTo } from "./mailpit";
import { enableTotp, enterCode } from "./totp";

// Each run uses new emails, because the server counts the requests of an email for an hour.
const run = Date.now();
const member = `e2e-link-${run}@selah.test`;
const linkSent =
  "如果這個 email 屬於一位成員，selah 會把登入連結寄到這個 email。請在 10 分鐘內用這個瀏覽器開啟連結。";
const linkUnusable =
  "這個登入連結已使用過、已超過 10 分鐘、不是這個瀏覽器最新要求的連結，或屬於另一個瀏覽器。請在開啟連結的瀏覽器重新要求連結。";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  setupLink(member);
});

const requestLink = async (page: Page, email: string) => {
  await clearMail(page, email);
  await page.goto("/");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "寄登入連結給我" }).click();
  await expect(page.getByRole("status")).toHaveText(linkSent);
};

const signInWith = async (page: Page, link: string) => {
  await page.goto(link);
  await expect(
    page.getByRole("heading", { level: 1, name: "以連結登入" }),
  ).toBeVisible();
  expect(page.url()).not.toContain("token");
  await page.getByRole("button", { name: "登入", exact: true }).click();
};

test("signs in with a mailed link once", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await requestLink(page, member);
  const link = await signInLinkMailedTo(page, member);

  await signInWith(page, link);
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(50);

  await signInWith(page, link);
  await expect(page.getByRole("alert")).toHaveText(linkUnusable);
});

test("a member who starts in the App signs in with a mailed link and the browser asks to allow the App", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  const request = appSignInRequest("link-app");
  await clearMail(page, member);
  await page.goto(request.page);
  await page.getByLabel("Email").fill(member);
  await page.getByRole("button", { name: "寄登入連結給我" }).click();
  await expect(page.getByRole("status")).toHaveText(linkSent);

  await signInWith(page, await signInLinkMailedTo(page, member));

  expect(await allowAndTrade(page, baseURL, request)).not.toBe("");
});

test("asks a member who enabled TOTP for a code after the link, also for the App", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  const withTotp = `e2e-link-totp-${run}@selah.test`;
  await setPassword(page, setupLink(withTotp));
  await signIn(page, withTotp);
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(50);
  const app = await enableTotp(page);
  await page.getByRole("button", { name: "登出" }).click();
  const request = appSignInRequest("link-totp");
  await clearMail(page, withTotp);
  await page.goto(request.page);
  await page.getByLabel("Email").fill(withTotp);
  await page.getByRole("button", { name: "寄登入連結給我" }).click();
  await expect(page.getByRole("status")).toHaveText(linkSent);

  await signInWith(page, await signInLinkMailedTo(page, withTotp));
  await enterCode(page, await app.nextCode());

  expect(await allowAndTrade(page, baseURL, request)).not.toBe("");
});

test("does not sign in another browser with the link", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await requestLink(page, member);
  const link = await signInLinkMailedTo(page, member);
  const browser = page.context().browser();
  if (!browser) throw new Error("the test runs in a browser");
  const other = await browser.newContext({ locale: "zh-Hant-TW" });
  const otherPage = await other.newPage();

  await signInWith(otherPage, link);

  await expect(otherPage.getByRole("alert")).toHaveText(linkUnusable);
  const list = await otherPage.request.get("/api/v1/music-works");
  expect(list.status()).toBe(401);
  await other.close();
});

test("answers a known and an unknown email the same and mails only the member", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const unknown = `e2e-unknown-${run}@selah.test`;
  const ask = (email: string) =>
    page.request.post("/api/v1/sign-in-links", { data: { email } });

  await requestLink(page, unknown);
  const stranger = await ask(unknown);
  await clearMail(page, member);
  const known = await ask(member);

  expect(known.status()).toBe(202);
  expect([known.status(), await known.text()]).toEqual([
    stranger.status(),
    await stranger.text(),
  ]);
  // The worker runs the jobs in the order they were queued, so the unknown email's jobs ran before this mail.
  await signInLinkMailedTo(page, member);
  expect(await mailCount(page, unknown)).toBe(0);
});

test("refuses a sixth request for one email in an hour", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const email = `e2e-limit-${run}@selah.test`;
  const statuses: number[] = [];
  for (let n = 0; n < 6; n += 1) {
    const response = await page.request.post("/api/v1/sign-in-links", {
      data: { email },
    });
    statuses.push(response.status());
  }

  expect(statuses).toEqual([202, 202, 202, 202, 202, 429]);
});
