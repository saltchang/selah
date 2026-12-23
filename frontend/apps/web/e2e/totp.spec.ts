import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { setPassword, setupLink, signIn, signOut } from "./admin";
import {
  authenticator,
  enableTotp,
  enterCode,
  type Authenticator,
} from "./totp";

// A new member per run, because the server counts the wrong codes of a member for 15 minutes.
const email = `e2e-totp-${Date.now()}@selah.test`;
const wrongCode = "這個 TOTP 碼不正確或已經使用過。請輸入 App 目前顯示的碼。";
const wrongRecoveryCode = "這個復原碼不正確或已經使用過。";

let app: Authenticator;
let usedCode = "";
let recoveryCodes: readonly string[] = [];

test.use({
  storageState: { cookies: [], origins: [] },
  // A dialog then opens without its fade, so axe reads the final colors.
  contextOptions: { reducedMotion: "reduce" },
});
// The tests share the member. A code works once per 30 seconds, so a test can wait for the next one.
test.describe.configure({ mode: "serial", timeout: 120_000 });

const expectNoViolations = async (page: Page) => {
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(a11y.violations).toEqual([]);
};

const expectSignedIn = (page: Page) =>
  expect(page.getByRole("main").getByRole("listitem")).toHaveCount(50);

const openSettings = async (page: Page) => {
  await page.getByRole("link", { name: "個人設定" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "個人設定" }),
  ).toBeVisible();
};

const shownRecoveryCodes = async (page: Page) => {
  const codes = page
    .getByRole("region", { name: "你的復原碼" })
    .getByRole("listitem");
  await expect(codes).toHaveCount(10);
  return codes.allTextContents();
};

/** Opens the dialog of a TOTP action, which asks for a code, and enters a recovery code in it. */
const enterRecoveryCode = async (page: Page, action: string, code: string) => {
  const dialog = page.getByRole("dialog", { name: action });
  await dialog.getByRole("textbox", { name: "復原碼" }).fill(code);
  await dialog.getByRole("button", { name: action }).click();
};

test("enables TOTP only after a right code, and shows the recovery codes once", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await setPassword(page, setupLink(email));
  await signIn(page, email);
  await expectSignedIn(page);
  await openSettings(page);
  await page.getByRole("button", { name: "設定 TOTP" }).click();
  await expect(
    page.getByRole("img", { name: "驗證器 App 的 QR code" }),
  ).toBeVisible();
  await expectNoViolations(page);
  const key = await page.getByRole("definition").textContent();
  app = authenticator((key ?? "").replaceAll(" ", ""));
  usedCode = await app.nextCode();
  const code = page.getByRole("textbox", { name: "TOTP 碼" });
  const enable = page.getByRole("button", { name: "啟用 TOTP" });

  await code.fill(String((Number(usedCode) + 1) % 1_000_000).padStart(6, "0"));
  await enable.click();
  await expect(page.getByRole("alert")).toHaveText(wrongCode);
  const status = await page.request.get("/api/v1/totp");
  expect(await status.json()).toMatchObject({ enabled: false });

  await code.fill(usedCode);
  await enable.click();
  recoveryCodes = await shownRecoveryCodes(page);
  await expectNoViolations(page);
  await page.getByRole("button", { name: "我已經存好復原碼" }).click();
  await expect(page.getByText("TOTP 已啟用")).toBeVisible();
  await expect(page.getByText("剩下的復原碼：10 個")).toBeVisible();
  await expectNoViolations(page);
});

test("asks for a TOTP code after the password, and refuses a code that was already used", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await page.goto("/");
  await signIn(page, email);

  await enterCode(page, usedCode);
  await expect(page.getByRole("alert")).toHaveText(wrongCode);
  await expectNoViolations(page);
  await enterCode(page, await app.nextCode());

  await expectSignedIn(page);
});

test("signs in with a recovery code once and shows how many are left", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const [recoveryCode = ""] = recoveryCodes;
  const enter = async () => {
    await page.goto("/");
    await signIn(page, email);
    await page.getByRole("button", { name: "使用復原碼" }).click();
    await page.getByRole("textbox", { name: "復原碼" }).fill(recoveryCode);
    await page.getByRole("button", { name: "完成登入" }).click();
  };

  await enter();
  await expect(page.getByRole("status")).toHaveText("剩下的復原碼：9 個");
  await page.getByRole("button", { name: "繼續使用 selah" }).click();
  await expectSignedIn(page);
  await signOut(page);

  await enter();
  await expect(page.getByRole("alert")).toHaveText(wrongRecoveryCode);

  await page.getByRole("button", { name: "使用 TOTP 碼" }).click();
  await enterCode(page, recoveryCodes[3] ?? "");
  await expect(page.getByRole("status")).toHaveText("剩下的復原碼：8 個");
});

test("replaces the recovery codes and disables TOTP, each after a code", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await page.goto("/");
  await signIn(page, email);
  await enterCode(page, await app.nextCode());
  await expectSignedIn(page);
  await openSettings(page);

  const oldCode = recoveryCodes[1] ?? "";
  await page.getByRole("button", { name: "重新產生復原碼" }).click();
  await page.getByRole("button", { name: "使用復原碼" }).click();
  await enterRecoveryCode(page, "重新產生復原碼", recoveryCodes[2] ?? "");
  recoveryCodes = await shownRecoveryCodes(page);
  await page.getByRole("button", { name: "我已經存好復原碼" }).click();

  await page.getByRole("button", { name: "停用 TOTP" }).click();
  await expectNoViolations(page);
  await page.getByRole("button", { name: "使用復原碼" }).click();
  await enterRecoveryCode(page, "停用 TOTP", oldCode);
  await expect(page.getByRole("alert")).toHaveText(wrongRecoveryCode);
  await enterRecoveryCode(page, "停用 TOTP", recoveryCodes[0] ?? "");
  await expect(page.getByText("TOTP 沒有啟用。")).toBeVisible();

  await page.getByRole("button", { name: "登出" }).click();
  await signIn(page, email);
  // The sign-in returns to the page that the member signed out from.
  await expect(page.getByText("TOTP 沒有啟用。")).toBeVisible();
});

test("refuses every code after 5 wrong ones, until selah create-admin removes the TOTP", async ({
  page,
}: {
  readonly page: Page;
}) => {
  // Its own member, because the wrong codes of the tests above still count.
  const limited = `e2e-totp-limit-${Date.now()}@selah.test`;
  await setPassword(page, setupLink(limited));
  await signIn(page, limited);
  await expectSignedIn(page);
  const limitedApp = await enableTotp(page);
  await page.getByRole("button", { name: "登出" }).click();
  await signIn(page, limited);
  await expect(
    page.getByRole("heading", { level: 1, name: "輸入 TOTP 碼" }),
  ).toBeVisible();

  const statuses: number[] = [];
  for (let n = 0; n < 5; n += 1) {
    const response = await page.request.post("/api/v1/session/totp", {
      data: { code: "0000-0000-0000-0000" },
    });
    statuses.push(response.status());
  }
  expect(statuses).toEqual([422, 422, 422, 422, 422]);
  await enterCode(page, await limitedApp.nextCode());
  await expect(page.getByRole("alert")).toHaveText(
    "嘗試太多次。請 15 分鐘後再試。",
  );

  await setPassword(page, setupLink(limited));
  await signIn(page, limited);
  await expectSignedIn(page);
});
