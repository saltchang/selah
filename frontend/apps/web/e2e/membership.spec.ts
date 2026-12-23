import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { password, runSql, signIn } from "./admin";
import { choose } from "./fields";
import { clearMail, invitationLinkMailedTo, latestMailTo } from "./mailpit";
import { invitationPath } from "./membership";

// Axe measures the contrast of a dialog that fades out as too low.
test.use({ contextOptions: { reducedMotion: "reduce" } });

// Each run uses new emails, because an email that joined cannot be invited again.
const run = Date.now();
const emailOf = (name: string) => `e2e-${name}-${run}@selah.test`;

// The name of an option includes its description.
const editor = "編輯者 新增與修改作品和樂譜檔";
const viewer = "觀察者 閱讀作品與樂譜檔";

const violations = async (page: Page) => {
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return a11y.violations;
};

const table = (page: Page, name: "成員" | "邀請") =>
  page.getByRole("grid", { name, exact: true });

const invitation = (page: Page, email: string) =>
  table(page, "邀請").getByRole("row").filter({ hasText: email });

const openMembers = async (page: Page) => {
  await page.goto("/admin/members");
  await expect(
    page.getByRole("heading", { level: 1, name: "教會成員" }),
  ).toBeVisible();
};

const invite = async (page: Page, email: string, role: string) => {
  await openMembers(page);
  await page.getByRole("button", { name: "邀請成員" }).click();
  const dialog = page.getByRole("dialog", { name: "寄送邀請" });
  await dialog.getByLabel("Email").fill(email);
  await choose(page, dialog, "權限角色", role);
  await dialog.getByRole("button", { name: "寄送邀請" }).click();
};

/** Opens the link in a browser without a session, as the invited person does. */
const asInvited = async (
  page: Page,
  link: string,
  look: (invited: Page) => Promise<void>,
) => {
  const context = await page
    .context()
    .browser()!
    .newContext({
      ignoreHTTPSErrors: true,
      locale: "zh-Hant-TW",
      baseURL: test.info().project.use.baseURL,
      storageState: { cookies: [], origins: [] },
    });
  const invited = await context.newPage();
  await invited.goto(link);
  await look(invited);
  await context.close();
};

const createAccount = async (page: Page, name: string) => {
  await page.getByLabel("姓名").fill(name);
  await page.getByLabel(/^密碼/).fill(password);
  await page.getByRole("button", { name: "建立帳號" }).click();
};

const linkSays = (page: Page, link: string, text: string) =>
  asInvited(page, link, async (invited) => {
    await expect(invited.getByText(text)).toBeVisible();
    await expect(invited.getByLabel("姓名")).toHaveCount(0);
  });

test("invites a person by mail, who joins with a password and sees no administration", async ({
  page,
}: {
  readonly page: Page;
}) => {
  test.setTimeout(60_000);
  const email = emailOf("joins");
  await page.goto("/");
  await page.getByRole("link", { name: "後台" }).click();
  await invite(page, email, editor);
  await expect(invitation(page, email)).toContainText("等待回覆");
  await expect(invitation(page, email)).toContainText("編輯者");
  expect(await violations(page)).toEqual([]);
  expect((await latestMailTo(page, email)).Subject).toBe("selah 邀請");
  const link = await invitationLinkMailedTo(page, email);

  await asInvited(page, link, async (invited) => {
    await expect(invited.getByLabel("Email")).toHaveValue(email);
    expect(invited.url()).not.toContain("token");
    expect(await violations(invited)).toEqual([]);
    await createAccount(invited, "王小明");
    await signIn(invited, email);
    await expect(invited.getByRole("main").getByRole("listitem")).toHaveCount(
      50,
    );

    for (const role of ["editor", "contributor", "viewer"]) {
      runSql(`UPDATE member SET role = '${role}' WHERE email = '${email}';`);
      await invited.goto("/");
      await expect(invited.getByRole("button", { name: "登出" })).toBeVisible();
      const own = await invited.request.get("/api/v1/me");
      expect(await own.json()).toMatchObject({ role });
      await expect(invited.getByRole("link", { name: "後台" })).toHaveCount(0);
      const invitations = await invited.request.get("/api/v1/invitations");
      expect(invitations.status()).toBe(404);
      const refused = await invited.request.post("/api/v1/invitations", {
        data: { email: emailOf("refused"), role: "viewer" },
      });
      expect(refused.status()).toBe(403);
      const members = (await (
        await invited.request.get("/api/v1/members")
      ).json()) as { readonly items: readonly { readonly email: unknown }[] };
      expect(members.items.length).toBeGreaterThan(0);
      expect(members.items.every((member) => member.email === null)).toBe(true);
    }
    await invited.goto("/admin/members");
    await expect(
      invited.getByRole("heading", { level: 1, name: "作品" }),
    ).toBeVisible();
  });

  await openMembers(page);
  await expect(invitation(page, email)).toContainText("已接受");
  await expect(
    table(page, "成員").getByRole("row").filter({ hasText: email }),
  ).toContainText("王小明");
  await linkSays(page, link, "這個邀請連結已使用過。");

  await invite(page, email, viewer);
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(
    "這個 email 已是成員。",
  );
});

test("an expired link stops working until the invitation is sent again, and a revoked link stops working", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const email = emailOf("resent");
  await invite(page, email, viewer);
  const first = await invitationLinkMailedTo(page, email);
  runSql(
    `UPDATE invitation SET expires_at = now() - interval '1 minute' WHERE email = '${email}';`,
  );
  await openMembers(page);
  await expect(invitation(page, email)).toContainText("已過期");
  await linkSays(page, first, "這個邀請連結已過期。");

  await clearMail(page, email);
  await invitation(page, email)
    .getByRole("button", { name: "重新寄出" })
    .click();
  await expect(invitation(page, email)).toContainText("等待回覆");
  const second = await invitationLinkMailedTo(page, email);
  await linkSays(page, first, "這個邀請連結已失效。");
  await asInvited(page, second, async (invited) => {
    await expect(invited.getByLabel("Email")).toHaveValue(email);
  });

  await invitation(page, email).getByRole("button", { name: "撤銷" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "撤銷" })
    .click();
  await expect(invitation(page, email)).toContainText("已撤銷");
  await linkSays(page, second, "這個邀請連結已失效。");
});

test("an administrator copies a link when the mail was not sent", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const email = emailOf("not-sent");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await invite(page, email, viewer);
  await latestMailTo(page, email);
  // The mail to a working SMTP service always arrives, so the test writes the state that a failure leaves.
  runSql(`UPDATE invitation SET mail = 'not_sent' WHERE email = '${email}';`);
  await openMembers(page);
  await expect(invitation(page, email)).toContainText("信沒有寄出");

  await invitation(page, email)
    .getByRole("button", { name: "產生連結" })
    .click();
  const dialog = page.getByRole("dialog", { name: "邀請連結" });
  await dialog.getByRole("button", { name: "複製邀請連結" }).click();
  await expect(dialog.getByText("已複製邀請連結。")).toBeVisible();
  expect(await violations(page)).toEqual([]);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  await expect(dialog.getByLabel("邀請連結")).toHaveValue(copied);
  await asInvited(page, copied, async (invited) => {
    await expect(invited.getByLabel("Email")).toHaveValue(email);
  });
});

test("the members' page and the invitation page show loading, a failure and no data", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const link = await invitationPath(page, emailOf("states"));
  let answer = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const lists = /\/api\/v1\/(members|invitations|held-invitation)(\?|$)/u;
  await page.route(lists, async (route: Readonly<Route>) => {
    await answered;
    await route.fulfill({ status: 500 });
  });
  await page.goto("/admin/members");
  await expect(page.getByText("正在載入成員…")).toBeVisible();
  await expect(page.getByText("正在載入邀請…")).toBeVisible();
  answer();
  await expect(page.getByText("伺服器發生錯誤。")).toHaveCount(2);
  await page.goto(link);
  await expect(page.getByText("伺服器發生錯誤。")).toBeVisible();

  await page.unroute(lists);
  await page.getByRole("button", { name: "再試一次" }).click();
  await expect(page.getByLabel("姓名")).toBeVisible();
  await page.route(lists, (route: Readonly<Route>) =>
    route.fulfill({ json: { items: [], next_cursor: null } }),
  );
  await page.goto("/admin/members");
  await expect(page.getByText("還沒有成員。")).toBeVisible();
  await expect(page.getByText("還沒有邀請。")).toBeVisible();
});
