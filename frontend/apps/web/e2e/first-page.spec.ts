import { expect, test, type Page, type Route } from "@playwright/test";
import { setPassword, setupLink, submitPassword } from "./admin";
import { allowAndTrade, appSignInRequest } from "./app";

const entryScript = /\/assets\/initial-[^/]+\.js$/u;

/**
 * Holds the web client's JavaScript until the returned function runs, so the test sees the page before hydration. That
 * function fails when no script was held, because then the client ran all along.
 */
const holdScript = async (page: Page): Promise<() => Promise<void>> => {
  let held = false;
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(entryScript, async (route: Readonly<Route>) => {
    held = true;
    await released;
    await route.continue();
  });
  return async () => {
    await expect.poll(() => held, "the page asks for the script").toBe(true);
    release();
  };
};

const consoleErrors = (page: Page): readonly string[] => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", ({ message }: Readonly<Error>) => errors.push(message));
  return errors;
};

test.use({ storageState: { cookies: [], origins: [] } });

test("a visitor types into the sign-in page before the JavaScript runs, and the client keeps it without a mismatch", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const errors = consoleErrors(page);
  const release = await holdScript(page);
  await page.goto("/", { waitUntil: "commit" });

  await expect(
    page.getByRole("heading", { level: 1, name: "登入" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "寄登入連結給我" }),
  ).toBeVisible();
  await page.getByLabel("Email").fill("before-hydration@selah.test");
  await release();

  await page.getByLabel(/^密碼/).fill("not the password!");
  await page.getByRole("button", { name: "登入", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Email 與密碼不相符。");
  await expect(page.getByLabel("Email")).toHaveValue(
    "before-hydration@selah.test",
  );
  // The browser logs the 401 of the wrong password; React logs a hydration mismatch as an error.
  expect(
    errors.filter((error) => !error.startsWith("Failed to load resource")),
  ).toEqual([]);
});

test("the App sign-in page offers Google only after the client reads the App's request", async ({
  page,
}: {
  readonly page: Page;
}) => {
  const errors = consoleErrors(page);
  const release = await holdScript(page);
  await page.goto("/app-sign-in#code_challenge=c1&state=s1", {
    waitUntil: "commit",
  });
  const google = page.getByRole("link", { name: "以 Google 登入" });
  await expect(google).toBeVisible();
  expect(await google.getAttribute("href")).toBeNull();
  await release();

  await expect(google).toHaveAttribute(
    "href",
    "/api/v1/sign-in/google?code_challenge=c1&state=s1",
  );
  expect(errors).toEqual([]);
});

test("a member who signs in on the App sign-in page before the JavaScript runs then allows the App once (#133)", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  const email = "before-hydration-app@selah.test";
  await setPassword(page, setupLink(email));
  const release = await holdScript(page);
  // On a slow network, the script that keeps a form sent before hydration arrives late too.
  await page.route(
    /\/assets\/prerender-[^/]+\.js$/u,
    async (route: Readonly<Route>) => {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      await route.continue();
    },
  );
  const request = appSignInRequest("before-hydration");
  await page.goto(request.page, { waitUntil: "commit" });
  await submitPassword(page, email);
  await release();

  await expect(page.getByRole("button", { name: "允許 App 登入" })).toHaveCount(
    1,
  );
  expect(await allowAndTrade(page, baseURL, request)).not.toBe("");
});

test.describe("in a browser that asks for English", () => {
  test.use({ locale: "en-US" });

  test("the sign-in page is in English before the JavaScript runs", async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    const release = await holdScript(page);
    await page.goto("/", { waitUntil: "commit" });

    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await release();
  });
});

test.describe("in a browser whose languages differ from its Accept-Language", () => {
  test.use({ locale: "en-US" });

  test("the client keeps the page's locale and what the visitor typed", async ({
    page,
  }: {
    readonly page: Page;
  }) => {
    // Playwright's locale sets both, so the test gives navigator.languages another language.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "languages", { get: () => ["zh-TW"] });
    });
    const release = await holdScript(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
    await page.getByLabel("Email").fill("before-hydration@selah.test");
    await release();

    await page.getByLabel(/^Password/u).fill("not the password!");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "The email and the password do not match.",
    );
    await expect(
      page.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveValue(
      "before-hydration@selah.test",
    );
  });
});
