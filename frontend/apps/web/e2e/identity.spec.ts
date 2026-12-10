import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { setPassword, setupLink, signIn } from "./admin";

// `selah create-admin` ends every session of its email, so these tests use another email than member.setup.ts.
const email = "e2e-identity@selah.test";
const cookieName = "__Host-selah_session";

const violations = async (page: Page) => {
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return a11y.violations;
};

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

test("shows the sign-in page to a visitor", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { level: 1, name: "登入" }),
  ).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(0);
  expect(await violations(page)).toEqual([]);
});

test("sets a password with a setup link once, signs in and signs out", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const link = setupLink(email);

  await page.goto(link);
  await expect(
    page.getByRole("heading", { level: 1, name: "設定密碼" }),
  ).toBeVisible();
  expect(page.url()).not.toContain("token");
  expect(await violations(page)).toEqual([]);

  await setPassword(page, link);
  await expect(page.getByRole("status")).toHaveText(
    "密碼已設定。請用這組密碼登入。",
  );
  await signIn(page, email);
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(50);

  const session = (await page.context().cookies()).find(
    ({ name }: Readonly<{ name: string }>) => name === cookieName,
  );
  expect(session).toMatchObject({
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "Lax",
  });

  await page.getByRole("button", { name: "登出" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "登入" }),
  ).toBeVisible();
  const afterSignOut = await page.request.get("/api/v1/music-works", {
    headers: { cookie: `${cookieName}=${session?.value ?? ""}` },
  });
  expect(afterSignOut.status()).toBe(401);

  await setPassword(page, link);
  await expect(page.getByRole("alert")).toHaveText(
    "這個設定連結已使用過，或已超過 30 分鐘。請向維運者索取新的連結。",
  );
});

test("refuses a wrong password and keeps the email", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await page.goto("/");
  await signIn(page, email, "not the password!");

  await expect(page.getByRole("alert")).toHaveText("Email 與密碼不相符。");
  await expect(page.getByLabel("Email")).toHaveValue(email);
});
