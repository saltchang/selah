import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { revokeSessions, setPassword, setupLink, signIn } from "./admin";
import { allowAndTrade, appSignInRequest, bearer, withoutCookie } from "./app";

const cookieName = "__Host-selah_session";

test("hands an App authorization code to the App and starts an App session", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  const request = appSignInRequest("s1");
  await page.goto(request.page);
  const token = await allowAndTrade(page, baseURL, request);
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(a11y.violations).toEqual([]);

  const api = await withoutCookie(baseURL);
  const works = await api.get("/api/v1/music-works", bearer(token));
  expect(works.status()).toBe(200);
  expect(works.headers()["selah-version"]).toMatch(/^\d+\.\d+\.\d+/);
});

test("ends the App session when the App signs out, so its token no longer works", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  const request = appSignInRequest("s2");
  await page.goto(request.page);
  const token = await allowAndTrade(page, baseURL, request);
  const api = await withoutCookie(baseURL);

  expect((await api.delete("/api/v1/session", bearer(token))).status()).toBe(
    204,
  );
  expect((await api.get("/api/v1/music-works", bearer(token))).status()).toBe(
    401,
  );
  expect((await page.request.get("/api/v1/music-works")).status()).toBe(200);
});

test("refuses the token of a web session as a bearer token", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  const webToken = (await page.context().cookies()).find(
    ({ name }: Readonly<{ name: string }>) => name === cookieName,
  )?.value;
  expect(webToken).toBeDefined();

  const api = await withoutCookie(baseURL);
  const works = await api.get("/api/v1/music-works", bearer(webToken ?? ""));

  expect(works.status()).toBe(401);
});

test.describe("in a browser without a session", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("shows the sign-in methods first, then asks once to allow the App", async ({
    page,
    baseURL,
  }: {
    readonly page: Page;
    readonly baseURL: string | undefined;
  }) => {
    const email = "app-sign-in@selah.test";
    await setPassword(page, setupLink(email));
    const request = appSignInRequest("visitor");

    await page.goto(request.page, { waitUntil: "commit" });
    await signIn(page, email);
    await expect(
      page.getByRole("button", { name: "允許 App 登入" }),
    ).toHaveCount(1);
    expect(await allowAndTrade(page, baseURL, request)).not.toBe("");
  });

  test("shows the sign-in methods first when the browser keeps the cookie of an ended session (#133)", async ({
    page,
    baseURL,
  }: {
    readonly page: Page;
    readonly baseURL: string | undefined;
  }) => {
    const email = "app-sign-in-ended@selah.test";
    await setPassword(page, setupLink(email));
    await page.goto("/");
    await signIn(page, email);
    await expect(
      page.getByRole("heading", { level: 1, name: "作品" }),
    ).toBeVisible();
    revokeSessions(email);
    const request = appSignInRequest("ended");

    await page.goto(request.page);
    await signIn(page, email);
    expect(await allowAndTrade(page, baseURL, request)).not.toBe("");
  });
});
