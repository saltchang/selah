import { createHash, randomBytes } from "node:crypto";
import { expect, request as requests, type Page } from "@playwright/test";

/** A sign-in request as the Tauri App makes one: the page it opens, and the verifier it keeps. */
export const appSignInRequest = (state: string) => {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return {
    verifier,
    state,
    page: `/app-sign-in#code_challenge=${challenge}&state=${state}`,
  };
};

// Requests without the member's cookie, as the Rust process of the Tauri App sends them.
export const withoutCookie = (baseURL: string | undefined) =>
  requests.newContext({ baseURL, ignoreHTTPSErrors: true });

export const bearer = (token: string) => ({
  headers: { authorization: `Bearer ${token}` },
});

/**
 * Allows the App on the page that the browser shows, then trades the App authorization code of the `selah` link for
 * the token of an App session, as the App does after the deep link.
 */
export const allowAndTrade = async (
  page: Page,
  baseURL: string | undefined,
  { verifier, state }: Readonly<{ verifier: string; state: string }>,
): Promise<string> => {
  await page.getByRole("button", { name: "允許 App 登入" }).click();
  const href =
    (await page
      .getByRole("link", { name: "開啟 selah App" })
      .getAttribute("href")) ?? "";
  const appLink = new URL(href);
  expect(appLink.protocol).toBe("selah:");
  expect(appLink.searchParams.get("state")).toBe(state);
  const session = await (
    await withoutCookie(baseURL)
  ).post("/api/v1/app-sessions", {
    data: { code: appLink.searchParams.get("code"), code_verifier: verifier },
  });
  expect(session.status()).toBe(201);
  return ((await session.json()) as { token: string }).token;
};
