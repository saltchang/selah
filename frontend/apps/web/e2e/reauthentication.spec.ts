import { expect, test, type Page, type Route } from "@playwright/test";
import { expectAccessible } from "./a11y";
import {
  endRecentAuthentication,
  password,
  runSql,
  setPassword,
  setupLink,
  signIn,
} from "./admin";
import { memberRow } from "./membership";
import {
  addDevice,
  addPasskey,
  openSettings,
  passkeys,
  row,
  webauthn,
} from "./passkey";
import { verification, verifyWithPassword } from "./reauthentication";
import { enableTotp } from "./totp";

const methods = "**/api/v1/reauthentication";
const wrongPasswordOrCode =
  "密碼或碼不正確，或這個碼已經使用過。請輸入 App 目前顯示的碼。";

test.use({
  storageState: { cookies: [], origins: [] },
  // A dialog then opens without its fade, so axe reads the final colors.
  contextOptions: { reducedMotion: "reduce" },
});

const newMember = async (page: Page, name: string): Promise<string> => {
  const email = `e2e-reauthentication-${name}-${Date.now()}@selah.test`;
  await setPassword(page, setupLink(email));
  await signIn(page, email);
  await expect(page.getByRole("button", { name: "登出" })).toBeVisible();
  return email;
};

const verifyWithPasskey = (page: Page) =>
  verification(page).getByRole("button", { name: "以 passkey 驗證" }).click();

const setUpTotp = (page: Page) =>
  page.getByRole("button", { name: "設定 TOTP" }).click();

test("adds a passkey at once within 15 minutes after the sign-in, and later only after the member verified", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const email = await newMember(page, "passkey");
  const cdp = await webauthn(page);
  const phone = await addDevice(cdp);
  await openSettings(page);
  let asked = 0;
  await page.route(methods, async (route: Readonly<Route>) => {
    asked += 1;
    await route.continue();
  });
  await addPasskey(page, "手機");
  expect(asked).toBe(0);

  await phone.takeAway();
  await addDevice(cdp);
  endRecentAuthentication(email);
  await passkeys(page).getByRole("button", { name: "新增 passkey" }).click();
  const dialog = page.getByRole("dialog", { name: "新增 passkey" });
  await dialog.getByRole("textbox", { name: "名稱" }).fill("筆電");
  await dialog.getByRole("button", { name: "新增 passkey" }).click();
  await verifyWithPassword(page);

  await expect(row(page, "筆電")).toBeVisible();
  await expect(verification(page)).toHaveCount(0);
  expect(asked).toBe(1);
});

test("removes a passkey after an administrator verified with it", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const email = await newMember(page, "remove");
  await addDevice(await webauthn(page));
  await openSettings(page);
  await addPasskey(page, "手機");
  endRecentAuthentication(email);

  await row(page, "手機").getByRole("button", { name: "移除" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "移除" })
    .click();
  await expect(verification(page)).toBeVisible();
  await expectAccessible(page);
  await verifyWithPasskey(page);

  await expect(row(page, "手機")).toHaveCount(0);
});

test("disables TOTP after the member verified, and leaves it on when the member cancels", async ({
  page,
}: {
  readonly page: Page;
}) => {
  test.setTimeout(90_000);
  const email = await newMember(page, "totp");
  const app = await enableTotp(page);
  await addDevice(await webauthn(page));
  await openSettings(page);
  await addPasskey(page, "手機");
  endRecentAuthentication(email);
  const disable = page.getByRole("button", { name: "停用 TOTP" });

  await disable.click();
  await verification(page).getByRole("button", { name: "取消" }).click();
  await expect(verification(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("TOTP 已啟用")).toBeVisible();

  await disable.click();
  await verifyWithPasskey(page);
  const dialog = page.getByRole("dialog", { name: "停用 TOTP" });
  await dialog
    .getByRole("textbox", { name: "TOTP 碼" })
    .fill(await app.nextCode());
  await dialog.getByRole("button", { name: "停用 TOTP" }).click();
  await expect(page.getByText("TOTP 沒有啟用。")).toBeVisible();
});

test("asks an administrator with a password and TOTP for both, before an invitation link and an MFA reset", async ({
  page,
}: {
  readonly page: Page;
}) => {
  test.setTimeout(120_000);
  const editor = await newMember(page, "editor");
  runSql(`UPDATE member SET role = 'editor' WHERE email = '${editor}';`);
  await enableTotp(page);
  await page.context().clearCookies();
  await page.goto("/");
  const email = await newMember(page, "administrator");
  const app = await enableTotp(page);
  const invited = `e2e-reauthentication-invited-${Date.now()}@selah.test`;
  const invitation = await page.request.post("/api/v1/invitations", {
    data: { email: invited, role: "viewer" },
  });
  expect(invitation.status()).toBe(201);
  runSql(`UPDATE invitation SET mail = 'not_sent' WHERE email = '${invited}';`);

  endRecentAuthentication(email);
  await page.goto("/admin/members");
  await page
    .getByRole("grid", { name: "邀請", exact: true })
    .getByRole("row")
    .filter({ hasText: invited })
    .getByRole("button", { name: "產生連結" })
    .click();
  await expect(
    verification(page).getByRole("button", { name: "以 passkey 驗證" }),
  ).toHaveCount(0);
  await verifyWithPassword(page, password, "000000");
  await expect(verification(page).getByRole("alert")).toHaveText(
    wrongPasswordOrCode,
  );
  await verifyWithPassword(page, password, await app.nextCode());
  const link = page.getByRole("dialog", { name: "邀請連結" });
  await expect(link.getByLabel("邀請連結")).toHaveValue(/\/invitation#token=/u);

  endRecentAuthentication(email);
  await page.goto("/admin/members");
  await (
    await memberRow(page, editor)
  )
    .getByRole("button", { name: "重設 MFA" })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "重設 MFA" })
    .click();
  await verifyWithPassword(page, password, await app.nextCode());
  await expect(
    page.getByText(`「${editor}」的 MFA 已重設。`).first(),
  ).toBeVisible();
});

test("counts wrong passwords together with the sign-ins of the member", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const email = await newMember(page, "limit");
  await openSettings(page);
  endRecentAuthentication(email);
  await setUpTotp(page);
  for (let n = 0; n < 5; n += 1) {
    const answered = page.waitForResponse("**/reauthentication/password");
    await verifyWithPassword(page, "a wrong password for selah");
    expect((await answered).status()).toBe(422);
    await expect(verification(page).getByRole("alert")).toHaveText(
      "這個密碼不正確。",
    );
  }

  await verifyWithPassword(page);
  await expect(verification(page).getByRole("alert")).toHaveText(
    "嘗試太多次。請 15 分鐘後再試。",
  );
  const signedIn = await page.request.post("/api/v1/session", {
    data: { email, password },
  });
  expect(signedIn.status()).toBe(429);
});

test("refuses each sensitive operation of the API until the member verified again", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const email = await newMember(page, "api");
  endRecentAuthentication(email);
  const id = crypto.randomUUID();
  const operations = [
    ["POST", "/passkeys/registration"],
    ["POST", "/passkeys"],
    ["DELETE", `/passkeys/${id}`],
    ["POST", "/totp/enrolment"],
    ["POST", "/totp/activation"],
    ["POST", "/totp/deactivation"],
    ["POST", "/totp/recovery-codes"],
    ["POST", `/invitations/${id}/link`],
    ["POST", `/members/${id}/mfa-reset`],
  ] as const;

  for (const [method, path] of operations) {
    const refused = await page.request.fetch(`/api/v1${path}`, { method });
    expect(refused.status(), path).toBe(403);
    expect(await refused.json(), path).toMatchObject({
      type: "/problems/reauthentication-required",
    });
  }
  const verified = await page.request.post(
    "/api/v1/reauthentication/password",
    {
      data: { password },
    },
  );
  expect(verified.status()).toBe(204);
  const enrolled = await page.request.post("/api/v1/totp/enrolment");
  expect(enrolled.status()).toBe(200);
});

for (const width of [640, 768, 1200])
  test(`shows how to verify, loading, a failure and no method at ${width} px`, async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    const email = await newMember(page, `states-${width}`);
    await page.setViewportSize({ width, height: 800 });
    await openSettings(page);
    endRecentAuthentication(email);
    const dialog = verification(page);
    const shot = async (state: string) => {
      await expectAccessible(page);
      await page.screenshot({
        path: test.info().outputPath(`reauthentication-${state}-${width}.png`),
      });
    };
    let answer = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route(methods, async (route: Readonly<Route>) => {
      await answered;
      await route.fulfill({ status: 500 });
    });

    await setUpTotp(page);
    await expect(dialog.getByText("正在載入驗證方式…")).toBeVisible();
    await shot("loading");
    answer();
    await expect(dialog.getByText("伺服器發生錯誤。")).toBeVisible();
    await shot("error");

    await page.unroute(methods);
    await dialog.getByRole("button", { name: "再試一次" }).click();
    await expect(dialog.getByLabel(/^密碼/u)).toBeVisible();
    await shot("password");
    await dialog.getByRole("button", { name: "取消" }).click();

    await page.route(methods, (route: Readonly<Route>) =>
      route.fulfill({ json: { passkey: false, password: false, code: false } }),
    );
    await setUpTotp(page);
    await expect(
      dialog.getByText("你沒有可用來驗證的密碼或 passkey。"),
    ).toBeVisible();
    await shot("empty");
  });
