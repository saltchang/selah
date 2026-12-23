import { createHmac } from "node:crypto";
import { expect, type Page } from "@playwright/test";

const stepSeconds = 30;
const base32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const bytesOf = (secret: string): Buffer => {
  const bits = Array.from(secret, (character) =>
    base32.indexOf(character).toString(2).padStart(5, "0"),
  ).join("");
  return Buffer.from(
    (bits.match(/.{8}/gu) ?? []).map((byte) => Number.parseInt(byte, 2)),
  );
};

/** The TOTP code of RFC 6238 with SHA-1, 6 digits and 30 seconds, as authenticator Apps compute it. */
const codeAt = (secret: string, step: number): string => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", bytesOf(secret)).update(counter).digest();
  const offset = (mac.at(-1) ?? 0) & 15;
  const digits = (mac.readUInt32BE(offset) & 0x7f_ff_ff_ff) % 1_000_000;
  return String(digits).padStart(6, "0");
};

export interface Authenticator {
  /** A code that the server has not used yet. The server takes one code per 30 seconds, so this can wait that long. */
  readonly nextCode: () => Promise<string>;
}

/** An authenticator App that holds the secret. */
export const authenticator = (secret: string): Authenticator => {
  let last = 0;
  return {
    nextCode: async () => {
      last = Math.max(last + 1, Math.floor(Date.now() / 1000 / stepSeconds));
      // The server also takes the code of the next 30 seconds.
      const opens = (last - 1) * stepSeconds * 1000;
      await new Promise((resolve) => {
        setTimeout(resolve, Math.max(0, opens - Date.now()));
      });
      return codeAt(secret, last);
    },
  };
};

/** Enables TOTP for the member who is signed in on the page. */
export const enableTotp = async (page: Page): Promise<Authenticator> => {
  const enrolment = await page.request.post("/api/v1/totp/enrolment");
  const { secret } = (await enrolment.json()) as { readonly secret: string };
  const app = authenticator(secret);
  const activation = await page.request.post("/api/v1/totp/activation", {
    data: { code: await app.nextCode() },
  });
  expect(activation.status()).toBe(200);
  return app;
};

/** Expects the step that asks for a TOTP code, before the member has a session, and enters the code. */
export const enterCode = async (page: Page, code: string): Promise<void> => {
  await expect(
    page.getByRole("heading", { level: 1, name: "輸入 TOTP 碼" }),
  ).toBeVisible();
  // The server of the page, not of baseURL: the App's sign-in page is on another host, with its own session.
  const list = await page.request.get(
    new URL("/api/v1/music-works", page.url()).href,
  );
  expect(list.status()).toBe(401);
  await page.getByRole("textbox", { name: "TOTP 碼" }).fill(code);
  await page.getByRole("button", { name: "完成登入" }).click();
};
