import { execSync } from "node:child_process";
import { expect, test, type Page, type Route } from "@playwright/test";
import { memberSession, setupLink, signOut } from "./admin";
import { allowAndTrade, appSignInRequest, bearer, withoutCookie } from "./app";
import { clearMail, signInLinkMailedTo } from "./mailpit";
import { enableTotp, enterCode } from "./totp";
import { invitationPath } from "./membership";

// e2e/oidc-mock.ts stands in for Google. `selah create-admin` creates the member that the Google account belongs to.
const email = "e2e-google@selah.test";
const failed =
  "Google 登入失敗。Google 帳號的 email 必須是成員的 email。請稍後再試，或改用其他方式登入。";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

/**
 * Opens the sign-in page, picks Google and fills the mock provider's form with the account `as`. The account is in
 * the Google Workspace domain `hd`, so Google is authoritative for its email; an empty `hd` sends no `hd`.
 */
const atGoogle = async (
  page: Page,
  as: string,
  tamper = "none",
  hd = "selah.test",
): Promise<void> => {
  await page.goto("/");
  await page.getByRole("link", { name: "以 Google 登入" }).click();
  await page.getByLabel("Google email").fill(as);
  await page.getByLabel("Workspace domain").fill(hd);
  await page.getByLabel("ID token change").selectOption(tamper);
};

const continueAtGoogle = (page: Page) =>
  page.getByRole("button", { name: "Continue" }).click();

const expectSignedIn = async (page: Page) => {
  await expect(page.getByRole("button", { name: "登出" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(50);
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

test("a member who starts in the App signs in with Google and the browser asks to allow the App", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  const request = appSignInRequest("google-app");
  await page.goto(request.page);
  await page.getByRole("link", { name: "以 Google 登入" }).click();
  await page.getByLabel("Google email").fill(email);
  await page.getByLabel("Workspace domain").fill("selah.test");
  await continueAtGoogle(page);

  expect(new URL(page.url()).pathname).toBe("/app-sign-in");
  const token = await allowAndTrade(page, baseURL, request);
  const works = await (
    await withoutCookie(baseURL)
  ).get("/api/v1/music-works", bearer(token));
  expect(works.status()).toBe(200);
});

test("a member who enabled TOTP enters a code after Google", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const member = `e2e-google-totp-${Date.now()}@selah.test`;
  setupLink(member);
  await atGoogle(page, member);
  await continueAtGoogle(page);
  await expectSignedIn(page);
  const app = await enableTotp(page);
  await signOut(page);

  await atGoogle(page, member);
  await continueAtGoogle(page);
  await enterCode(page, await app.nextCode());

  await expectSignedIn(page);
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

test("a Google account without hd outside Gmail is not linked to the member with its email", async ({
  page,
}: {
  readonly page: Page;
}) => {
  // A new member, because the first test linked the account of `email`, which then signs in by its subject.
  const member = `e2e-google-unlinked-${Date.now()}@selah.test`;
  setupLink(member);
  await atGoogle(page, member, "none", "");
  await continueAtGoogle(page);
  await expectFailed(page);
});

// Without hd, only the link lets the account sign in: Google is not authoritative for its email.
test("an administrator recovered with selah create-admin no longer signs in with the linked Google account", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const admin = `e2e-google-recovered-${Date.now()}@selah.test`;
  setupLink(admin);
  for (const hd of ["selah.test", ""]) {
    await atGoogle(page, admin, "none", hd);
    await continueAtGoogle(page);
    await expectSignedIn(page);
    await signOut(page);
  }

  setupLink(admin);
  await atGoogle(page, admin, "none", "");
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

test("an invited person joins with the Google account of the invited email", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const invited = `e2e-google-invited-${Date.now()}@selah.test`;
  const context = await page.context().browser()!.newContext({
    baseURL: test.info().project.use.baseURL,
    ignoreHTTPSErrors: true,
    locale: "zh-Hant-TW",
    storageState: memberSession,
  });
  const admin = await context.newPage();
  const path = await invitationPath(admin, invited, "contributor");

  await page.goto(path);
  await page.getByRole("link", { name: "以 Google 登入" }).click();
  await page.getByLabel("Google email").fill(invited);
  await page.getByLabel("Workspace domain").fill("selah.test");
  await continueAtGoogle(page);

  await expectSignedIn(page);
  const own = await page.request.get("/api/v1/me");
  expect(await own.json()).toMatchObject({ role: "contributor" });
  await admin.goto("/admin/members");
  await expect(
    admin
      .getByRole("grid", { name: "成員", exact: true })
      .getByRole("row")
      .filter({ hasText: invited }),
  ).toContainText(`Google ${invited}`);
  await expect(
    admin
      .getByRole("grid", { name: "邀請", exact: true })
      .getByRole("row")
      .filter({ hasText: invited }),
  ).toContainText("已接受");
  await context.close();
});

// The default sends the request from Caddy's own network namespace, so Caddy sees the client address 127.0.0.1.
const fromAnotherClient =
  process.env["SELAH_ANOTHER_CLIENT"] ??
  "docker run --rm --network container:$(docker compose --file deploy/compose.yaml ps --quiet caddy) " +
    "curlimages/curl:8.24.0@sha256:7e4453d5b75226300a567e6b7b865d8c0da503d1550bbf5cd57849d69c8d9d4c " +
    "--silent --insecure --output /dev/null --write-out %{http_code} https://localhost/api/v1/sign-in/google";

const startGoogle = (page: Page, forwardedFor: string) =>
  page.request.get("/api/v1/sign-in/google", {
    headers: { "x-forwarded-for": forwardedFor },
    maxRedirects: 0,
  });

test("Caddy counts Google sign-ins by the client that connects, whatever X-Forwarded-For it sends", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  test.skip(!baseURL?.startsWith("https://"), "the server runs without Caddy");
  test.setTimeout(120_000);

  const statuses: number[] = [];
  for (let n = 0; n < 21 && !statuses.includes(429); n += 1) {
    const response = await startGoogle(page, `203.0.113.${n}`);
    statuses.push(response.status());
  }
  expect(statuses.at(-1)).toBe(429);
  expect(statuses.slice(0, -1).every((status) => status === 303)).toBe(true);

  const repoRoot = new URL("../../../../", import.meta.url).pathname;
  expect(execSync(fromAnotherClient, { cwd: repoRoot, encoding: "utf8" })).toBe(
    "303",
  );

  // The client is under the limit again once its oldest counted request is a minute old.
  const limited = await startGoogle(page, "203.0.113.99");
  const wait = Number(limited.headers()["retry-after"] ?? "0");
  await page.waitForTimeout(wait * 1000);
  expect((await startGoogle(page, "203.0.113.100")).status()).toBe(303);
});
