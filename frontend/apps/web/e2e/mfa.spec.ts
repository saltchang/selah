import { expect, test, type Browser, type Page } from "@playwright/test";
import { expectAccessible } from "./a11y";
import { runSql, setPassword, setupLink, signIn, signOut } from "./admin";
import { allowAndTrade, appSignInRequest, bearer, withoutCookie } from "./app";
import {
  addDevice,
  addPasskey,
  openSettings,
  passkeys,
  row,
  signInWithPasskey,
  webauthn,
} from "./passkey";
import { createWorkWithScore } from "./fields";
import { authenticator, enableTotp } from "./totp";

// These tests run against a server that requires MFA. The other tests sign in with a password only.

type Role = "administrator" | "contributor" | "editor" | "viewer";

const lastMfa =
  "管理者與編輯者需要 MFA，所以 selah 保留你最後一種 MFA。請先設定另一種。";

test.use({ contextOptions: { reducedMotion: "reduce" } });

/** A member with a password, no MFA and no session. */
const newMember = async (page: Page, role: Role): Promise<string> => {
  const email = `e2e-mfa-${role}-${Date.now()}@selah.test`;
  await setPassword(page, setupLink(email));
  runSql(`UPDATE member SET role = '${role}' WHERE email = '${email}';`);
  await page.goto("/");
  return email;
};

const title = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });

/** Registers a passkey on the screen that sets up MFA, which then closes. */
const setUpPasskey = async (page: Page): Promise<void> => {
  await addDevice(await webauthn(page));
  await passkeys(page).getByRole("button", { name: "新增 passkey" }).click();
  const dialog = page.getByRole("dialog", { name: "新增 passkey" });
  await dialog.getByRole("textbox", { name: "名稱" }).fill("手機");
  await dialog.getByRole("button", { name: "新增 passkey" }).click();
  await expect(title(page, "設定 MFA")).toHaveCount(0);
};

/** Enables TOTP on the screen that sets up MFA, which then closes. */
const setUpTotp = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "設定 TOTP" }).click();
  const secret = await page.getByRole("definition").textContent();
  const app = authenticator(secret?.replaceAll(/\s/gu, "") ?? "");
  await page
    .getByRole("textbox", { name: "TOTP 碼" })
    .fill(await app.nextCode());
  await page.getByRole("button", { name: "啟用 TOTP" }).click();
  await page.getByRole("button", { name: "我已經存好復原碼" }).click();
};

const statusOf = async (page: Page, path: string): Promise<number> =>
  (await page.request.get(path)).status();

test("lets an editor without MFA only set it up, and then use selah", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await signIn(page, await newMember(page, "editor"));
  await expect(title(page, "設定 MFA")).toBeVisible();
  await expectAccessible(page);
  await page.goto("/search?q=0001");
  await expect(title(page, "設定 MFA")).toBeVisible();
  const refused = await page.request.get("/api/v1/music-works");
  expect(refused.status()).toBe(403);
  expect(await refused.json()).toMatchObject({
    type: "/problems/mfa-required",
  });

  await setUpPasskey(page);

  await expect(page.getByRole("link", { name: "個人設定" })).toBeVisible();
  expect(await statusOf(page, "/api/v1/music-works")).toBe(200);
});

test("asks an administrator whose only MFA is a passkey to sign in with it", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const email = await newMember(page, "administrator");
  await signIn(page, email);
  await setUpPasskey(page);
  await expect(page.getByRole("link", { name: "個人設定" })).toBeVisible();
  await signOut(page);

  await signIn(page, email);
  await expect(page.getByRole("alert")).toHaveText(
    "管理者與編輯者需要 MFA，而你的 MFA 是 passkey。請以 passkey 登入。",
  );
  expect(await statusOf(page, "/api/v1/me")).toBe(401);
  await signInWithPasskey(page);
  await expect(page.getByRole("button", { name: "登出" })).toBeVisible();
});

for (const role of ["contributor", "viewer"] as const)
  test(`signs in a ${role} without MFA as before`, async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    await signIn(page, await newMember(page, role));
    await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(50);
  });

test("keeps the last MFA of an administrator", async ({
  page,
}: {
  readonly page: Page;
}) => {
  // The third TOTP code can take 30 seconds to become valid.
  test.setTimeout(60_000);
  await signIn(page, await newMember(page, "administrator"));
  await expect(title(page, "設定 MFA")).toBeVisible();
  const totp = await enableTotp(page);
  await page.getByRole("button", { name: "我已在另一個視窗設定 MFA" }).click();
  await openSettings(page);

  const disable = async () => {
    await page.getByRole("button", { name: "停用 TOTP" }).click();
    const dialog = page.getByRole("dialog", { name: "停用 TOTP" });
    await dialog
      .getByRole("textbox", { name: "TOTP 碼" })
      .fill(await totp.nextCode());
    await dialog.getByRole("button", { name: "停用 TOTP" }).click();
    return dialog;
  };
  const refused = await disable();
  await expect(refused.getByRole("alert")).toHaveText(lastMfa);
  await refused.getByRole("button", { name: "取消" }).click();

  await addDevice(await webauthn(page));
  await addPasskey(page, "手機");
  await disable();
  await expect(page.getByRole("button", { name: "設定 TOTP" })).toBeVisible();
  await row(page, "手機").getByRole("button", { name: "移除" }).click();
  const confirm = page.getByRole("alertdialog");
  await confirm.getByRole("button", { name: "移除" }).click();
  await expect(page.getByRole("alert")).toHaveText(lastMfa);
  await expect(row(page, "手機")).toBeVisible();
});

test("asks an editor to set up MFA in the browser before the App signs in", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  const email = await newMember(page, "editor");
  const request = appSignInRequest("mfa");
  await page.goto("about:blank");
  await page.goto(request.page);
  await signIn(page, email);
  await expect(title(page, "設定 MFA")).toBeVisible();
  await expect(page.getByRole("button", { name: "允許 App 登入" })).toHaveCount(
    0,
  );

  await setUpTotp(page);
  const token = await allowAndTrade(page, baseURL, request);

  const api = await withoutCookie(baseURL);
  const works = await api.get("/api/v1/music-works", bearer(token));
  expect(works.status()).toBe(200);
});

/** The row of a member, who can be on a later page of the list. */
const memberRow = async (page: Page, email: string) => {
  const list = page.getByRole("region", { name: "成員", exact: true });
  const found = list.getByRole("row").filter({ hasText: email });
  const more = list.getByRole("button", { name: "載入更多" });
  await expect(async () => {
    if (!(await found.isVisible())) await more.click({ timeout: 1000 });
    await expect(found).toBeVisible({ timeout: 1000 });
  }).toPass();
  return found;
};

test("an administrator resets the MFA of an editor, who keeps the saved works and sets up MFA again", async ({
  page,
  browser,
  baseURL,
}: {
  readonly page: Page;
  readonly browser: Readonly<Pick<Browser, "newContext">>;
  readonly baseURL: string | undefined;
}) => {
  test.setTimeout(90_000);
  const editor = await newMember(page, "editor");
  await signIn(page, editor);
  await setUpPasskey(page);
  await enableTotp(page);
  await page.goto("/");
  const work = `E2E MFA reset ${Date.now()}`;
  const created = await createWorkWithScore(page, work);
  await created.getByRole("button", { name: `把「${work}」存到裝置` }).click();
  await expect(created.getByText(`已把「${work}」存到裝置。`)).toBeVisible();

  const context = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    locale: "zh-Hant-TW",
    reducedMotion: "reduce",
  });
  const admin = await context.newPage();
  const administrator = await newMember(admin, "administrator");
  await signIn(admin, administrator);
  await setUpPasskey(admin);
  await admin.goto("/admin/members");
  const own = await memberRow(admin, administrator);
  await expect(own.getByRole("button")).toHaveCount(0);
  const target = await memberRow(admin, editor);
  await target.getByRole("button", { name: "重設 MFA" }).click();
  const dialog = admin.getByRole("alertdialog", {
    name: `重設「${editor}」的 MFA？`,
  });
  await expectAccessible(admin);
  expect(await statusOf(page, "/api/v1/music-works")).toBe(200);
  await dialog.getByRole("button", { name: "重設 MFA" }).click();
  await expect(
    admin.getByText(`「${editor}」的 MFA 已重設。`).first(),
  ).toBeVisible();
  await context.close();

  await page.reload();
  await expect(title(page, "登入")).toBeVisible();
  await signIn(page, editor);
  await expect(title(page, "設定 MFA")).toBeVisible();
  await setUpTotp(page);
  await page.goto("/");

  await expect(
    page
      .getByRole("region", { name: "已存到裝置" })
      .getByText(work, { exact: true }),
  ).toBeVisible();
  const forbidden = await page.request.post(
    `/api/v1/members/${crypto.randomUUID()}/mfa-reset`,
  );
  expect(await forbidden.json()).toMatchObject({
    type: "/problems/forbidden",
  });
});
