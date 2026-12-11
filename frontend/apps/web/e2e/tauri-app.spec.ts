import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { setPassword, setupLink, signIn } from "./admin";

// The Linux build of the Tauri App, which tauri-driver starts. Without it, as in `pnpm e2e`, this test is skipped.
const application = process.env["SELAH_APP"];
// The App opens the sign-in page with xdg-open; the xdg-open on PATH writes each URL to this file instead of a browser.
const opened = process.env["SELAH_APP_OPENED"] ?? "";
// The App calls selah directly: it does not trust the certificate authority of Caddy.
const server = process.env["SELAH_APP_SERVER"] ?? "http://127.0.0.1:8080";
const driver = "http://127.0.0.1:4444";
const email = "app@selah.test";
const elementKey = "element-6066-11e4-a52e-4f735466cecf";

type Element = Readonly<Record<typeof elementKey, string>>;

// shortcut: calls the W3C WebDriver endpoints with fetch instead of a WebDriver client; add one when a second test drives the App.
const webDriver = async (
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: object,
): Promise<unknown> => {
  const response = await fetch(`${driver}${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const { value } = (await response.json()) as { readonly value: unknown };
  if (!response.ok)
    throw new Error(`${method} ${path}: ${JSON.stringify(value)}`);
  return value;
};

const driverReady = async (): Promise<boolean> => {
  try {
    // tauri-driver serves WebDriver only over HTTP on this host.
    // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request
    return (await fetch(`${driver}/status`)).ok;
  } catch {
    return false;
  }
};

const startApp = async () => {
  await expect.poll(driverReady).toBe(true);
  const { sessionId } = (await webDriver("POST", "/session", {
    capabilities: { alwaysMatch: { "tauri:options": { application } } },
  })) as { readonly sessionId: string };
  const session = `/session/${sessionId}`;
  const find = async (css: string) =>
    (await webDriver("POST", `${session}/elements`, {
      using: "css selector",
      value: css,
    })) as readonly Element[];
  const one = async (css: string) => {
    // The webview renders in software under Xvfb, so the first screen can take longer than expect's 5 seconds.
    await expect
      .poll(async () => (await find(css)).length, { timeout: 30_000 })
      .toBeGreaterThan(0);
    const [element] = await find(css);
    return `${session}/element/${element?.[elementKey] ?? ""}`;
  };
  return {
    find,
    type: async (css: string, text: string) =>
      webDriver("POST", `${await one(css)}/value`, { text }),
    click: async (css: string) =>
      webDriver("POST", `${await one(css)}/click`, {}),
    attachScreen: async () => {
      const source = (await webDriver("GET", `${session}/source`)) as string;
      const png = (await webDriver("GET", `${session}/screenshot`)) as string;
      // The errors of the first start are gone, so the App starts again under another URL while the script records them.
      const script = (await webDriver("POST", `${session}/execute/async`, {
        script: `const done = arguments[arguments.length - 1];
          const errors = [];
          const record = (e) => errors.push(String(e?.error ?? e) + "\\n" + (e?.error?.stack ?? e?.stack ?? ""));
          const consoleError = console.error;
          console.error = (...args) => { errors.push(args.map((a) => String(a) + "\\n" + (a?.stack ?? "")).join(" ")); consoleError(...args); };
          addEventListener("error", record);
          addEventListener("unhandledrejection", (e) => record(e.reason));
          const src = document.querySelector("script[type=module]")?.src ?? "";
          import(src + "?again").then(
            () => setTimeout(() => done(["root: " + document.getElementById("root")?.innerHTML, ...errors].join("\\n---\\n")), 3000),
            (e) => done(String(e) + "\\n" + e?.stack));`,
        args: [],
      })) as string;
      console.log(`The App's script: ${script}`);
      const files = {
        "app-source.html": source,
        "app-script.txt": script,
        "app-screen.png": Buffer.from(png, "base64"),
      };
      for (const [name, body] of Object.entries(files)) {
        const path = test.info().outputPath(name);
        writeFileSync(path, body);
        await test.info().attach(name, { path });
      }
    },
    quit: () => webDriver("DELETE", session),
  };
};

const lastOpened = (): string =>
  existsSync(opened)
    ? (readFileSync(opened, "utf8").trim().split("\n").at(-1) ?? "")
    : "";

const allowApp = async (page: Page) =>
  page.getByRole("button", { name: "允許 App 登入" }).click();

test.skip(application === undefined, "SELAH_APP names no build of the App");
// The system browser has no session of the member yet.
test.use({ storageState: { cookies: [], origins: [] } });

test("signs in to the Tauri App in the system browser and lists the music works", async ({
  page,
}: {
  readonly page: Page;
}) => {
  // Starting the App, two sign-ins and the hand-over of the link take longer than the default 30 seconds.
  test.setTimeout(180_000);
  await setPassword(page, setupLink(email));
  const app = await startApp();
  try {
    await app.type("input[name=url]", server);
    await app.click("form button");
    await expect
      .poll(async () => (await app.find("input[name=url]")).length)
      .toBe(0);
    await app.click("form button");

    await expect.poll(lastOpened).toContain(`${server}/app-sign-in#`);
    await page.goto(lastOpened());
    await allowApp(page);
    await signIn(page, email);
    await allowApp(page);
    const link =
      (await page
        .getByRole("link", { name: "開啟 selah App" })
        .getAttribute("href")) ?? "";
    // The system browser opens a selah link as a second process of the App, which hands the link to the first.
    const handOver = spawnSync(application ?? "", [link], { timeout: 30_000 });

    expect(handOver.status).toBe(0);
    await expect.poll(async () => (await app.find("main li")).length).toBe(50);
  } catch (error) {
    await app.attachScreen();
    throw error;
  } finally {
    await app.quit();
  }
});
