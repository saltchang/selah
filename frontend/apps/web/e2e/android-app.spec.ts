import { on, once } from "node:events";
import { createServer, type Socket } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import {
  _android as android,
  chromium,
  expect,
  test,
  type AndroidDevice,
  type Browser,
  type Page,
} from "@playwright/test";
import { password, setPassword, setupLink } from "./admin";

// The App on the device calls this URL, which reaches selah from the device's own loopback address.
const server = process.env["SELAH_APP_SERVER"] ?? "http://127.0.0.1:18080";
const pkg = "io.github.saltchang.selah";
const email = "android@selah.test";

let device: AndroidDevice;

const shell = async (command: string) =>
  (await device.shell(command)).toString().trim();

const appPid = () => shell(`pidof ${pkg}`);

const appScreen = async () => {
  const page = await (
    await device.webView({ pkg }, { timeout: 60_000 })
  ).page();
  // Playwright's locators time out in the App's webview, so the test reads and changes the DOM with evaluate.
  const read = () =>
    page.evaluate(() => ({
      serverForm: document.querySelectorAll("input[name=url]").length,
      signInButtons: document.querySelectorAll("main form button").length,
      signOut: document.querySelectorAll("header form").length,
      works: document.querySelectorAll("main li").length,
    }));
  return { page, read };
};

/** Starts the App connected to the server and signed out, and returns a function that presses 「在瀏覽器登入」. */
const startSignIn = async () => {
  await shell(`am start -W -n ${pkg}/.MainActivity`);
  const { page, read } = await appScreen();
  await expect
    .poll(async () => {
      const screen = await read();
      return screen.serverForm + screen.signInButtons + screen.signOut;
    })
    .toBeGreaterThan(0);
  if ((await read()).serverForm > 0) {
    await page.evaluate((url) => {
      const input = document.querySelector<HTMLInputElement>("input[name=url]");
      if (input) input.value = url;
      document.querySelector<HTMLFormElement>("main form")?.requestSubmit();
    }, server);
  }
  if ((await read()).signOut > 0) {
    await page.evaluate(() =>
      document.querySelector<HTMLFormElement>("header form")?.requestSubmit(),
    );
  }
  await expect.poll(read).toMatchObject({ serverForm: 0, signOut: 0 });
  return () =>
    page.evaluate(() =>
      document.querySelector<HTMLFormElement>("main form")?.requestSubmit(),
    );
};

// Opens a local port that carries each connection to an abstract socket on the device. `adb forward` opens its port
// on the machine of the adb server, which is not this machine when the adb server runs on the device.
const bridge = async (socket: string) => {
  const abort = new AbortController();
  const { signal } = abort;
  const listener = createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  signal.addEventListener("abort", () => listener.close());
  const connections = on(listener, "connection", {
    signal,
  }) as AsyncIterableIterator<[Socket]>;
  const ignore = () => undefined;
  void (async () => {
    for await (const [client] of connections) {
      void (async () => {
        const opening = device.open(`localabstract:${socket}`);
        const timer = setTimeout(() => client.destroy(), 10_000);
        const remote = await opening.finally(() => clearTimeout(timer));
        if (client.destroyed) return remote.close();
        remote.on("data", client.write.bind(client));
        remote.on("close", client.destroy.bind(client));
        client.on("close", () => void remote.close().catch(ignore));
        for await (const data of client) await remote.write(data as Buffer);
      })().catch(() => client.destroy());
    }
  })().catch(ignore);
  const address = listener.address();
  return {
    port: typeof address === "object" && address ? address.port : 0,
    close: () => abort.abort(),
  };
};

/** Brings the browser that opens the server's links to the front. */
const showBrowser = async () => {
  const activity = await shell(
    `cmd package resolve-activity --brief -a android.intent.action.VIEW -d ${server} | tail -n 1`,
  );
  const [browser] = activity.split("/");
  expect(browser).toMatch(/^[\w.]+$/);
  await shell(`monkey -p ${browser} -c android.intent.category.LAUNCHER 1`);
};

/** Signs in and allows the App in the browser tab that the App opened, then returns the 「開啟 selah App」 link. */
const allowInBrowser = async (tab: Page) => {
  const link = tab.getByRole("link", { name: "開啟 selah App" });
  const allow = tab.getByRole("button", { name: "允許 App 登入" });
  await expect
    .poll(
      async () => {
        if ((await link.count()) > 0) return true;
        if ((await allow.count()) > 0) {
          await allow.click({ noWaitAfter: true });
        } else if ((await tab.getByLabel("Email").count()) > 0) {
          await tab.getByLabel("Email").fill(email);
          await tab.getByLabel("密碼", { exact: true }).fill(password);
          await tab
            .getByRole("button", { name: "登入", exact: true })
            .click({ noWaitAfter: true });
        }
        return false;
      },
      { timeout: 120_000, intervals: [2_000] },
    )
    .toBe(true);
  return link;
};

/**
 * Runs the sign-in flow in the App and the member's browser. Before the browser opens the link, `disrupt` does to the
 * App what Android or the member does while the browser is in front. The App then shows the music works.
 */
const signIn = async (disrupt: () => Promise<void>) => {
  const { port, close } = await bridge("chrome_devtools_remote");
  const attach = async (attempts: number): Promise<Browser> =>
    chromium
      .connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 30_000 })
      .catch(async (error: unknown) => {
        if (attempts <= 1) throw error;
        return attach(attempts - 1);
      });
  // The member's browser on Android does not show Playwright the tabs it opens after Playwright connects, so each
  // look at the tabs of this server connects again.
  const connect = async () => {
    const browser = await attach(6);
    const serverTabs = (browser.contexts()[0]?.pages() ?? []).filter((tab) =>
      tab.url().startsWith(server),
    );
    return { browser, serverTabs };
  };
  const signInTab = async (
    attempts: number,
  ): Promise<{ browser: Browser; tab: Page }> => {
    const { browser, serverTabs } = await connect();
    const [tab] = serverTabs;
    if (tab) return { browser, tab };
    await browser.close();
    if (attempts <= 1) throw new Error("the browser has no tab of the server");
    await sleep(1_000);
    return signInTab(attempts - 1);
  };
  try {
    // Some devices freeze a browser in the background, and a frozen browser never answers on its DevTools socket.
    await showBrowser();
    const earlier = await connect();
    await Promise.all(earlier.serverTabs.map(async (tab) => tab.close()));
    await earlier.browser.close();
    const pressSignIn = await startSignIn();
    await pressSignIn();
    const { browser, tab } = await signInTab(30);
    await tab.bringToFront();
    const link = await allowInBrowser(tab);
    expect(await appPid()).not.toBe("");
    await disrupt();
    // A click from Playwright waits for a navigation that never comes, because the link leaves the browser.
    await link.dispatchEvent("click");
    await browser.close().catch(() => undefined);
  } finally {
    close();
  }
  const { read } = await appScreen();
  await expect
    .poll(async () => (await read()).works, { timeout: 60_000 })
    .toBe(50);
};

test.skip(
  process.env["SELAH_ANDROID"] !== "1",
  "SELAH_ANDROID is not 1, so no Android device runs the App",
);
test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial", timeout: 600_000 });

test.beforeAll(async () => {
  const [first] = await android.devices({ omitDriverInstall: true });
  if (!first) throw new Error("adb lists no Android device");
  device = first;
  await shell("settings put global always_finish_activities 0");
});

test.afterAll(async () => {
  await shell("settings put global always_finish_activities 0");
  await device.close();
});

test("signs in while the App's process keeps running", async ({
  page,
}: {
  readonly page: Page;
}) => {
  await setPassword(page, setupLink(email));
  await signIn(async () => {});
});

test("signs in with 「不保留活動」 on", async () => {
  await shell("settings put global always_finish_activities 1");
  await signIn(async () => {});
  await shell("settings put global always_finish_activities 0");
});

test("signs in after Android ends the App's process while the App stays in recents", async () => {
  await signIn(async () => {
    await shell(`am kill ${pkg}`);
    await expect.poll(appPid).toBe("");
  });
});

test("signs in after the member swipes the App away from recents", async () => {
  await signIn(async () => {
    const task = await shell(
      `dumpsys activity recents 2>/dev/null | sed -nE '/Recent #.*A=[0-9]*:${pkg}/{s/.*#([0-9]+) .*/\\1/p;q;}'`,
    );
    expect(task).toMatch(/^\d+$/);
    // Swiping a task away removes it and ends its process; `stack remove` only removes the task.
    await shell(`am stack remove ${task}`);
    await shell(`am kill ${pkg}`);
    await expect.poll(appPid).toBe("");
  });
});
