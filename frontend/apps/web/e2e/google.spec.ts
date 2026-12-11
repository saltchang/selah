import { expect, test, type Page, type Route } from "@playwright/test";
import { setupLink } from "./admin";
import { clearMail, signInLinkMailedTo } from "./mailpit";

// e2e/oidc-mock.ts stands in for Google. `selah create-admin` creates the member that the Google account belongs to.
const email = "e2e-google@selah.test";
const failed =
  "Google 登入失敗。Google 帳號的 email 必須是成員的 email。請稍後再試，或改用其他方式登入。";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

/** Opens the sign-in page, picks Google and continues at the mock provider with the account `as`. */
const atGoogle = async (
  page: Page,
  as: string,
  tamper = "none",
): Promise<void> => {
  await page.goto("/");
  await page.getByRole("link", { name: "以 Google 登入" }).click();
  await page.getByLabel("Google email").fill(as);
  await page.getByLabel("ID token change").selectOption(tamper);
};

const continueAtGoogle = (page: Page) =>
  page.getByRole("button", { name: "Continue" }).click();

const expectSignedIn = async (page: Page) => {
  await expect(page.getByRole("button", { name: "登出" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(50);
};

const signOut = async (page: Page) => {
  await page.getByRole("button", { name: "登出" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "登入" }),
  ).toBeVisible();
};

const expectFailed = async (page: Page) => {
  await expect(page.getByRole("alert")).toHaveText(failed);
  expect(new URL(page.url()).pathname).toBe("/");
  const list = await page.request.get("/api/v1/music-works");
  expect(list.status()).toBe(401);
};

test.beforeAll(() => {
  setupLink(email);
});

test("a member signs in with Google, signs out and signs in again", async ({
  page,
}: {
  readonly page: Page;
}) => {
  for (const _ of [1, 2]) {
    await atGoogle(page, email);
    await continueAtGoogle(page);
    await expectSignedIn(page);
    await signOut(page);
  }
});

for (const tamper of ["signature", "issuer", "audience", "nonce"]) {
  test(`an ID token with another ${tamper} signs in no one`, async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    await atGoogle(page, email, tamper);
    await continueAtGoogle(page);
    await expectFailed(page);
  });
}

test("a Google account whose email is no member's signs in no one", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await atGoogle(page, "stranger@selah.test");
  await continueAtGoogle(page);
  await expectFailed(page);
});

test("the callback URL opened in another browser signs in no one", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await atGoogle(page, email);
  const callback = page.waitForRequest("**/api/v1/sign-in/google/callback?**");
  await page.route(
    "**/api/v1/sign-in/google/callback?**",
    (route: Readonly<Route>) => route.abort(),
  );
  await continueAtGoogle(page);
  const url = (await callback).url();

  const other = await page.context().browser()!.newContext({
    ignoreHTTPSErrors: true,
    locale: "zh-Hant-TW",
  });
  const otherPage = await other.newPage();
  await otherPage.goto(url);
  await expectFailed(otherPage);
  await other.close();
});

test("a sign-in link and a Google sign-in in one browser leave each other working", async ({
  page,
}: {
  readonly page: Page;
}) => {
  // A new member per run, because the server counts the link requests of an email for an hour.
  const member = `e2e-google-link-${Date.now()}@selah.test`;
  setupLink(member);
  await clearMail(page, member);
  await page.goto("/");
  await page.getByLabel("Email").fill(member);
  await page.getByRole("button", { name: "寄登入連結給我" }).click();
  await expect(page.getByRole("status")).toBeVisible();
  const link = await signInLinkMailedTo(page, member);

  await atGoogle(page, member);
  await continueAtGoogle(page);
  await expectSignedIn(page);
  await signOut(page);

  await page.goto(link);
  await page.getByRole("button", { name: "登入", exact: true }).click();
  await expectSignedIn(page);
});
