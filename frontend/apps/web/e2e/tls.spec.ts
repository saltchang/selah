import { expect, test, type Page } from "@playwright/test";

interface ResponseReceived {
  readonly type: string;
  readonly response: {
    readonly securityDetails?: { readonly keyExchangeGroup?: string };
  };
}

test("negotiates the X25519MLKEM768 key exchange with the reverse proxy", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL?: string;
}) => {
  test.skip(
    baseURL?.startsWith("https:") !== true && process.env["CI"] === undefined,
    "SELAH_URL is not the https URL of the reverse proxy",
  );
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  const keyExchangeGroup = new Promise<string | undefined>((resolve) => {
    cdp.on("Network.responseReceived", (event: ResponseReceived) => {
      if (event.type === "Document") {
        resolve(event.response.securityDetails?.keyExchangeGroup);
      }
    });
  });

  await page.goto("/");

  expect(await keyExchangeGroup).toBe("X25519MLKEM768");
});
