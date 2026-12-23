import { expect, type CDPSession, type Page } from "@playwright/test";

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

export const addDevice = async (cdp: Devices) => {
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

export const webauthn = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  return cdp;
};

export const passkeys = (page: Page) =>
  page.getByRole("region", { name: "Passkey" });
export const row = (page: Page, name: string) =>
  passkeys(page)
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name }) });

export const openSettings = async (page: Page) => {
  await page.getByRole("link", { name: "個人設定" }).click();
  await expect(passkeys(page)).toBeVisible();
};

export const addPasskey = async (page: Page, name: string) => {
  await passkeys(page).getByRole("button", { name: "新增 passkey" }).click();
  const dialog = page.getByRole("dialog", { name: "新增 passkey" });
  await dialog.getByRole("textbox", { name: "名稱" }).fill(name);
  await dialog.getByRole("button", { name: "新增 passkey" }).click();
  await expect(row(page, name)).toBeVisible();
};

export const signInWithPasskey = (page: Page) =>
  page.getByRole("button", { name: "以 passkey 登入" }).click();
