import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test, type Page, type Response } from "@playwright/test";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
// `exec`, not `run`: parallel tests that each start a container use up the few addresses of the proxy network.
const createAdmin =
  process.env["SELAH_CREATE_ADMIN"] ??
  "docker compose --file deploy/compose.yaml exec -T selah selah create-admin";

// The default runs psql as the superuser in the PostgreSQL container of `deploy/compose.yaml`.
const psql =
  process.env["SELAH_PSQL"] ??
  "docker compose --file deploy/compose.yaml exec -T postgres psql --quiet --set ON_ERROR_STOP=1 --username postgres --dbname selah";

export const password = "correct horse battery staple";
export const memberSession = "test-results/member-session.json";

/** The same session as request headers. lighthouserc.json reads it, so Lighthouse opens the home page and not the sign-in page. */
export const sessionHeaders = "test-results/session-headers.json";

/** A new setup link for the administrator with this email, who then has no password and no session. */
export const setupLink = (email: string): string =>
  execSync(`${createAdmin} --email ${email}`, {
    cwd: repoRoot,
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .at(-1) ?? "";

/** Runs SQL as the superuser, for a state that no page or command sets, such as an expired link. */
export const runSql = (sql: string): void => {
  execSync(psql, { cwd: repoRoot, input: sql });
};

/** Revokes every session of the member with this email, as a member who removes a device will. */
export const revokeSessions = (email: string): void => {
  runSql(
    `UPDATE session SET revoked_at = now() WHERE member_id = (SELECT id FROM member WHERE email = '${email}');`,
  );
};

/** Moves the last verification of the member's identity out of the 15 minutes in which sensitive operations need none. */
export const endRecentAuthentication = (email: string): void => {
  runSql(
    `UPDATE session SET authenticated_at = now() - interval '16 minutes' WHERE member_id = (SELECT id FROM member WHERE email = '${email}');`,
  );
};

export const setPassword = async (page: Page, link: string): Promise<void> => {
  await page.goto(link);
  await page.getByLabel("新密碼").fill(password);
  // A navigation right after the click would cancel the request, and the member would have no password.
  const answered = page.waitForResponse("**/api/v1/password-setup");
  await page.getByRole("button", { name: "設定密碼" }).click();
  await answered;
};

/** Waits for the home page, the first page of a signed-in member. */
export const expectHome = (page: Page): Promise<void> =>
  expect(page.getByRole("heading", { level: 1, name: "首頁" })).toBeVisible();

/** Submits the sign-in form. Before the JavaScript runs, the page sends no request until then. */
export const submitPassword = async (
  page: Page,
  email: string,
  typed = password,
): Promise<void> => {
  await expect(
    page.getByRole("heading", { level: 1, name: "登入" }),
  ).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^密碼/).fill(typed);
  await page.getByRole("button", { name: "登入", exact: true }).click();
};

/** Signs in, after a wait when the parallel tests used up the sign-ins that selah admits from one client in a minute. */
export const signIn = async (
  page: Page,
  email: string,
  typed = password,
): Promise<void> => {
  // A sign-out just before is a DELETE of the same path.
  const answered = page.waitForResponse(
    (response: Readonly<Response>) =>
      response.url().endsWith("/api/v1/session") &&
      response.request().method() === "POST",
  );
  await submitPassword(page, email, typed);
  const answer = await answered;
  if (answer.status() !== 429) return;
  const wait = Number(answer.headers()["retry-after"] ?? "0") * 1000;
  // The limit of one email lasts longer, and no test should reach it.
  expect(wait).toBeLessThanOrEqual(60_000);
  test.setTimeout(test.info().timeout + wait);
  await page.waitForTimeout(wait);
  await signIn(page, email, typed);
};

/** Waits for the sign-in page, because a navigation right after the click would cancel the request. */
export const signOut = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "登出" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "登入" }),
  ).toBeVisible();
};
