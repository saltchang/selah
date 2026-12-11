import { createHash, randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, request as requests, test, type Page } from "@playwright/test";

const cookieName = "__Host-selah_session";
const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");

// Requests without the member's cookie, as the Rust process of the Tauri App sends them.
const withoutCookie = (baseURL: string | undefined) =>
  requests.newContext({ baseURL, ignoreHTTPSErrors: true });

const bearer = (token: string) => ({
  headers: { authorization: `Bearer ${token}` },
});

test("hands an App authorization code to the App and starts an App session", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  await page.goto(`/app-sign-in#code_challenge=${challenge}&state=s1`);
  await page.getByRole("button", { name: "允許 App 登入" }).click();
  const link = page.getByRole("link", { name: "開啟 selah App" });
  const appLink = new URL((await link.getAttribute("href")) ?? "");
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();

  expect(a11y.violations).toEqual([]);
  expect(appLink.protocol).toBe("selah:");
  expect(appLink.searchParams.get("state")).toBe("s1");

  const api = await withoutCookie(baseURL);
  const session = await api.post("/api/v1/app-sessions", {
    data: { code: appLink.searchParams.get("code"), code_verifier: verifier },
  });
  expect(session.status()).toBe(201);
  const { token } = (await session.json()) as { token: string };

  const works = await api.get("/api/v1/music-works", bearer(token));
  expect(works.status()).toBe(200);
  expect(works.headers()["selah-version"]).toMatch(/^\d+\.\d+\.\d+/);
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
