import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type CDPSession,
  type Page,
  type Route,
} from "@playwright/test";
import { runSql, setPassword, setupLink, signIn, signOut } from "./admin";
import { allowAndTrade, appSignInRequest, bearer, withoutCookie } from "./app";
import { enableTotp } from "./totp";

const refused =
  "selah 不接受這個 passkey。它可能已被移除。請改用另一個 passkey，或以其他方法登入。";
const finishSignIn = "**/api/v1/session/passkey";

test.use({
  storageState: { cookies: [], origins: [] },
  // A dialog then opens without its fade, so axe reads the final colors.
  contextOptions: { reducedMotion: "reduce" },
});

const expectNoViolations = async (page: Page) => {
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(a11y.violations).toEqual([]);
};

type Devices = Readonly<Pick<CDPSession, "send">>;

/** Connects a device that keeps passkeys, and checks the member's fingerprint or PIN each time. */
const connect = async (cdp: Devices) => {
  const { authenticatorId } = await cdp.send(
    "WebAuthn.addVirtualAuthenticator",
    {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    },
  );
  return authenticatorId;
};

const addDevice = async (cdp: Devices) => {
  const authenticatorId = await connect(cdp);
  return {
    stopVerifying: () =>
      cdp.send("WebAuthn.setUserVerified", {
        authenticatorId,
        isUserVerified: false,
      }),
    /** Takes the device away, and returns the action that brings it back with its passkeys. */
    takeAway: async () => {
      const { credentials } = await cdp.send("WebAuthn.getCredentials", {
        authenticatorId,
      });
      await cdp.send("WebAuthn.removeVirtualAuthenticator", {
        authenticatorId,
      });
      return async () => {
        const returned = await connect(cdp);
        for (const credential of credentials)
          await cdp.send("WebAuthn.addCredential", {
            authenticatorId: returned,
            credential,
          });
      };
    },
  };
};

const webauthn = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  return cdp;
};

const newMember = async (page: Page, name: string) => {
  const email = `e2e-passkey-${name}-${Date.now()}@selah.test`;
  await setPassword(page, setupLink(email));
  await signIn(page, email);
  await expectSignedIn(page);
  return email;
};

const expectSignedIn = (page: Page) =>
  expect(page.getByRole("button", { name: "登出" })).toBeVisible();

const passkeys = (page: Page) => page.getByRole("region", { name: "Passkey" });
const row = (page: Page, name: string) =>
  passkeys(page)
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name }) });

const openSettings = async (page: Page) => {
  await page.getByRole("link", { name: "個人設定" }).click();
  await expect(passkeys(page)).toBeVisible();
};

const addPasskey = async (page: Page, name: string) => {
  await passkeys(page).getByRole("button", { name: "新增 passkey" }).click();
  const dialog = page.getByRole("dialog", { name: "新增 passkey" });
  await dialog.getByRole("textbox", { name: "名稱" }).fill(name);
  await dialog.getByRole("button", { name: "新增 passkey" }).click();
  await expect(row(page, name)).toBeVisible();
};

const signInWithPasskey = (page: Page) =>
  page.getByRole("button", { name: "以 passkey 登入" }).click();

/** Fails when the condition about the member's rows is false. */
const expectInDatabase = (email: string, condition: string) =>
  runSql(
    `DO $$ DECLARE m uuid := (SELECT id FROM member WHERE email = '${email}'); BEGIN ASSERT ${condition}; END $$;`,
  );

test("registers a passkey and signs in with it, without an email and without a TOTP code", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const email = await newMember(page, "first");
  await enableTotp(page);
  await addDevice(await webauthn(page));
  await openSettings(page);
  await expect(passkeys(page).getByText("你還沒有 passkey。")).toBeVisible();
  await addPasskey(page, "我的手機");
  await expect(row(page, "我的手機")).toContainText("還沒有使用");
  await expectNoViolations(page);

  await signOut(page);
  await expectNoViolations(page);
  await signInWithPasskey(page);
  await expectSignedIn(page);
  await expect(row(page, "我的手機")).not.toContainText("還沒有使用");
  expectInDatabase(
    email,
    "(SELECT count(*) = 1 FROM audit_event WHERE member_id = m AND action = 'passkey.registered')",
  );
});

test("signs in with the second passkey only, after the member removed the first", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const email = await newMember(page, "second");
  const cdp = await webauthn(page);
  const phone = await addDevice(cdp);
  await openSettings(page);
  await addPasskey(page, "手機");
  const bringPhoneBack = await phone.takeAway();
  const laptop = await addDevice(cdp);
  await addPasskey(page, "筆電");

  await row(page, "手機").getByRole("button", { name: "移除" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "移除" })
    .click();
  await expect(row(page, "手機")).toHaveCount(0);
  expectInDatabase(
    email,
    "(SELECT count(*) = 1 FROM audit_event WHERE member_id = m AND action = 'passkey.removed')",
  );
  await signOut(page);
  await signInWithPasskey(page);
  await expectSignedIn(page);

  await signOut(page);
  await laptop.takeAway();
  await bringPhoneBack();
  await signInWithPasskey(page);
  await expect(page.getByRole("alert")).toHaveText(refused);
});

test("refuses a passkey answer without user verification", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await newMember(page, "unverified");
  const device = await addDevice(await webauthn(page));
  await openSettings(page);
  await addPasskey(page, "手機");
  await signOut(page);

  await device.stopVerifying();
  // A browser that ignores the server's demand to verify the member.
  await page.route(
    "**/api/v1/sign-in/passkey",
    async (route: Readonly<Route>) => {
      const response = await route.fetch();
      const { options } = (await response.json()) as { options: object };
      await route.fulfill({
        response,
        json: { options: { ...options, userVerification: "discouraged" } },
      });
    },
  );
  const answered = page.waitForResponse(finishSignIn);
  await signInWithPasskey(page);

  expect((await answered).status()).toBe(401);
  await expect(page.getByRole("alert")).toHaveText(refused);
});

test("refuses a passkey answer that was already used", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  await newMember(page, "replay");
  await addDevice(await webauthn(page));
  await openSettings(page);
  await addPasskey(page, "手機");
  await signOut(page);
  const answered = page.waitForResponse(finishSignIn);
  await signInWithPasskey(page);
  const first = await answered;
  expect(first.status()).toBe(204);

  const { cookie = "" } = await first.request().allHeaders();
  const second = await (
    await withoutCookie(baseURL)
  ).post("/api/v1/session/passkey", {
    headers: { cookie },
    data: first.request().postDataJSON() as object,
  });

  expect(cookie).toContain("__Host-selah_passkey=");
  expect(second.status()).toBe(401);
});

test("signs in to the App with a passkey", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  await newMember(page, "app");
  await addDevice(await webauthn(page));
  await openSettings(page);
  await addPasskey(page, "手機");
  await signOut(page);

  const request = appSignInRequest("passkey");
  await page.goto("about:blank");
  await page.goto(request.page);
  await signInWithPasskey(page);
  const token = await allowAndTrade(page, baseURL, request);

  const api = await withoutCookie(baseURL);
  const works = await api.get("/api/v1/music-works", bearer(token));
  expect(works.status()).toBe(200);
});

test("removes the administrator's passkeys with create-admin", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const email = await newMember(page, "recovery");
  await addDevice(await webauthn(page));
  await openSettings(page);
  await addPasskey(page, "手機");
  expectInDatabase(
    email,
    "(SELECT count(*) = 1 FROM passkey WHERE member_id = m)",
  );

  setupLink(email);

  expectInDatabase(
    email,
    "(SELECT count(*) = 0 FROM passkey WHERE member_id = m)",
  );
  await page.goto("/");
  await signInWithPasskey(page);
  await expect(page.getByRole("alert")).toHaveText(refused);
});
