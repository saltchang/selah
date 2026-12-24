import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import {
  endRecentAuthentication,
  expectHome,
  setPassword,
  setupLink,
  signIn,
  signOut,
} from "./admin";
import {
  addDevice,
  addPasskey,
  openSettings,
  signInWithPasskey,
  webauthn,
} from "./passkey";
import { enableTotp, enterCode } from "./totp";
import { invitationPath } from "./membership";
import { onlyVersion, scorePages, uploadScore } from "./fields";
import { verifyWithPassword } from "./reauthentication";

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
  const find = async (css: string): Promise<readonly Element[]> =>
    webDriver("POST", `${session}/elements`, {
      using: "css selector",
      value: css,
    }).then(
      (elements) => elements as readonly Element[],
      // WebKitGTK's driver reports a stale element when React replaces a matched node during the search.
      async (error: unknown) =>
        String(error).includes("stale element reference")
          ? find(css)
          : Promise.reject(error),
    );
  const one = async (css: string) => {
    // The webview renders in software under Xvfb, so the first screen can take longer than expect's 5 seconds.
    await expect
      .poll(async () => (await find(css)).length, { timeout: 30_000 })
      .toBeGreaterThan(0);
    const [element] = await find(css);
    return `${session}/element/${element?.[elementKey] ?? ""}`;
  };
  // The driver cannot click in the side panel while it slides in.
  const panelIsOpen = async () =>
    expect
      .poll(() =>
        webDriver("POST", `${session}/execute/sync`, {
          script:
            "const panel = document.querySelector('[role=dialog]'); return panel !== null && Math.round(panel.getBoundingClientRect().right) <= innerWidth;",
          args: [],
        }),
      )
      .toBe(true);
  return {
    find,
    panelIsOpen,
    /** Opens a path of the App's own webview, which has no address bar. */
    open: async (path: string) => {
      const url = (await webDriver("GET", `${session}/url`)) as string;
      await webDriver("POST", `${session}/url`, {
        url: new URL(path, url).href,
      });
    },
    valueOf: async (css: string) =>
      webDriver("GET", `${await one(css)}/property/value`),
    type: async (css: string, text: string) =>
      webDriver("POST", `${await one(css)}/value`, { text }),
    click: async (css: string) =>
      webDriver("POST", `${await one(css)}/click`, {}),
    attachScreen: async () => {
      const source = (await webDriver("GET", `${session}/source`)) as string;
      const png = (await webDriver("GET", `${session}/screenshot`)) as string;
      const files = {
        "app-source.html": source,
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

type App = Readonly<Awaited<ReturnType<typeof startApp>>>;

// The sign-in screen: one button, and no server URL or sign-out. Clicking the button would start another sign-in, so
// the test only waits for the screen. A WebDriver session runs one command at a time, so the finds run in turn.
const atSignIn = async (app: App) =>
  expect
    .poll(
      async () => [
        (await app.find("main form button")).length,
        (await app.find("input[name=url]")).length,
        (await app.find("header form")).length,
      ],
      { timeout: 30_000 },
    )
    .toEqual([1, 0, 0]);

const showsLyrics = async (app: App) => {
  const sections = "[role=dialog] article [lang=zh-Hant] [role=group]";
  // The seeded version has four sections of lyrics.
  await expect.poll(async () => (await app.find(sections)).length).toBe(4);
  await app.click("[role=dialog] article a[href$='/lyrics']");
  await expect
    .poll(async () => [
      (await app.find("[role=dialog] article nav [role=link]")).length,
      (await app.find(sections)).length,
    ])
    .toEqual([4, 4]);
  await app.panelIsOpen();
};

/** The home page lists the version that the member just opened. */
const showsRecentVersion = async (app: App) => {
  await app.open("/");
  await expect
    .poll(
      async () =>
        (await app.find("main section li a[href^='/versions/']")).length,
    )
    .toBe(1);
};

const showsMembers = async (app: App) => {
  await app.click('header a[href="/admin/members"]');
  // The members and the invitations each have a table with at least one row.
  await expect
    .poll(async () => (await app.find("table:has(tbody tr)")).length, {
      timeout: 30_000,
    })
    .toBe(2);
};

const showsSearch = async (app: App) => {
  // The window is narrower than 1,200 px, so the search box opens over the full screen.
  await app.open("/");
  await app.click(".selah-search-box-trigger");
  await app.type("[role=dialog] input[name=q]", "0001");
  await expect
    .poll(async () => (await app.find("[role=dialog] [role=option]")).length)
    .toBeGreaterThan(0);
  await app.open("/search?q=0001");
  await expect
    .poll(async () => (await app.find("main li h2")).length)
    .toBeGreaterThan(0);
  // The seeded versions have a key, beats per minute, a time signature and a language.
  await app.open("/search?key=Eb&lang=zh-Hant");
  await expect
    .poll(async () => [
      (await app.find("main section button[aria-expanded]")).length >= 4,
      (await app.find("main li h2")).length,
    ])
    .toEqual([true, 50]);
  // The key is the first filter. The URL has one key, so the others come from the server.
  await app.click("main section button[aria-expanded]");
  await expect
    .poll(
      async () => (await app.find("[role=dialog] input[type=checkbox]")).length,
    )
    .toBeGreaterThan(1);
};

const showsNewWork = async (app: App) => {
  await app.open("/works/new");
  await expect
    .poll(async () => (await app.find("main input[name=title]")).length)
    .toBe(1);
  await app.type("main input[name=title]", "Music work 0001");
  // The page lists the seeded work with the same title.
  await expect
    .poll(async () => (await app.find("main section li a")).length)
    .toBeGreaterThan(0);
};

/** Gives the first work of the list a theme, a scripture reference and a related work. */
const addLinks = async (page: Page) => {
  const listed = await page.request.get("/api/v1/music-works?limit=2");
  const { items } = (await listed.json()) as {
    readonly items: readonly { readonly id: string }[];
  };
  const links = {
    themes: { name: "恩典" },
    "scripture-references": {
      book: "EPH",
      start_chapter: 2,
      start_verse: 8,
      end_chapter: 2,
      end_verse: 9,
    },
    "related-works": { music_work_id: items[1]?.id },
  };
  for (const [kind, data] of Object.entries(links)) {
    const path = `/api/v1/music-works/${items[0]?.id}/${kind}`;
    expect((await page.request.post(path, { data })).status()).toBe(201);
  }
};

/** Creates a work that credits a person, as the member who is signed in to the page. */
const createCredit = async (page: Page) => {
  const post = async (path: string, data: object) => {
    const created = await page.request.post(path, { data });
    expect(created.status()).toBe(201);
    return ((await created.json()) as { readonly id: string }).id;
  };
  const work = await post("/api/v1/music-works", { title: "E2E App credit" });
  const person = await post("/api/v1/people", { name: "E2E App person" });
  const credit = `/api/v1/music-works/${work}/credits/lyricist/${person}`;
  expect((await page.request.put(credit)).status()).toBe(204);
  return { work, person };
};

const showsPerson = async (
  app: App,
  { work, person }: Readonly<{ work: string; person: string }>,
) => {
  await app.open(`/people/${person}`);
  await expect
    .poll(async () => (await app.find(`main a[href="/works/${work}"]`)).length)
    .toBe(1);
  await app.open(`/works/${work}`);
  await expect
    .poll(
      async () => (await app.find(`main a[href="/people/${person}"]`)).length,
    )
    .toBe(1);
  await app.click(`main section:has(a[href="/people/${person}"]) button`);
  await expect
    .poll(async () => (await app.find("main input[role=combobox]")).length)
    .toBe(1);
};

/** Uploads a PDF to the only version of the work. Resolves to the path of its score. */
const createScore = async (page: Page, work: string) => {
  const { id } = await onlyVersion(page, work);
  await uploadScore(page, id, "staff", scorePages(2));
  return `/versions/${id}/score`;
};

const showsScore = async (app: App, score: string) => {
  await app.open(score);
  await expect
    .poll(
      async () =>
        (await app.find("[role=tabpanel] [role=tabpanel]:not([inert]) canvas"))
          .length,
      { timeout: 30_000 },
    )
    .toBe(1);
  // Starts service mode.
  await app.click("[role=tabpanel] button[data-variant=secondary]");
  await expect
    .poll(
      async () => [
        (await app.find(".selah-service-chrome")).length,
        (await app.find("[role=tabpanel]:not([inert]) canvas")).length,
      ],
      { timeout: 30_000 },
    )
    .toEqual([1, 1]);
};

const appLink = async (page: Page): Promise<string> =>
  (await page
    .getByRole("link", { name: "開啟 selah App" })
    .getAttribute("href")) ?? "";

/** Allows the App in the system browser, and returns the link that opens the App. */
const allowApp = async (page: Page): Promise<string> => {
  await page.getByRole("button", { name: "允許 App 登入" }).click();
  return appLink(page);
};

/** Opens the link as the system browser does: a second process of the App hands it to the first. */
const openLink = (link: string) =>
  expect(spawnSync(application ?? "", [link], { timeout: 30_000 }).status).toBe(
    0,
  );

const handOver = async (app: App, link: string) => {
  await atSignIn(app);
  openLink(link);
  // The home page starts with a verse.
  await expect
    .poll(async () => (await app.find("main blockquote")).length)
    .toBe(1);
};

/** Asks for a sign-in in a new App, and ends its process as Android does while the member uses the browser. */
const openSignInPage = async () => {
  const app = await startApp();
  try {
    await expect
      .poll(async () => (await app.find("main form button")).length, {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);
    // The App keeps the server that an earlier test chose.
    if ((await app.find("input[name=url]")).length > 0) {
      await app.type("input[name=url]", server);
      await app.click("main form button");
    }
    await atSignIn(app);
    await app.click("main form button");
    await expect.poll(lastOpened).toContain(`${server}/app-sign-in#`);
  } catch (error) {
    await app.attachScreen();
    throw error;
  } finally {
    await app.quit();
  }
};

/** A new process of the App opens at the sign-in screen, with no works on it. */
const opensSignedOut = async () => {
  const app = await startApp();
  try {
    await atSignIn(app);
    expect(await app.find("main li")).toHaveLength(0);
  } catch (error) {
    await app.attachScreen();
    throw error;
  } finally {
    await app.quit();
  }
};

test.skip(application === undefined, "SELAH_APP names no build of the App");
// The system browser has no session of the member yet.
test.use({ storageState: { cookies: [], origins: [] } });

test("signs a member with TOTP in to the Tauri App in the system browser after the App's process ended, opens a work, its lyrics, the home page, a score and the membership pages, and signs out", async ({
  page,
}: {
  readonly page: Page;
}) => {
  // Starting the App three times, three sign-ins and the hand-over of the link take longer than the default 30 seconds.
  test.setTimeout(240_000);
  await setPassword(page, setupLink(email));
  // This session belongs to the host of baseURL, so the browser still has none for the server that the App calls.
  await signIn(page, email);
  await expectHome(page);
  await addLinks(page);
  const invited = `e2e-app-invited-${Date.now()}@selah.test`;
  const invitation = await invitationPath(page, invited);
  const totp = await enableTotp(page);

  const credited = await createCredit(page);
  const score = await createScore(page, credited.work);

  await openSignInPage();
  await page.goto(lastOpened());
  await signIn(page, email);
  await enterCode(page, await totp.nextCode());
  const link = await allowApp(page);

  const app = await startApp();
  try {
    await handOver(app, link);

    await app.open("/search");
    await expect.poll(async () => (await app.find("main li")).length).toBe(50);
    await app.click("main li a");
    await expect
      .poll(async () => (await app.find("[role=dialog] article li")).length)
      .toBe(7);
    // The themes, the scripture references and the related works each show one item after the four versions.
    expect(
      await app.find("[role=dialog] article section[tabindex='-1'] li"),
    ).toHaveLength(3);

    await app.panelIsOpen();
    await app.click("[role=dialog] article li a");
    // The first list has the key, the time signature and the BPM, and the second one the other three fields.
    await expect
      .poll(async () => (await app.find("[role=dialog] article dd")).length)
      .toBe(6);
    await app.panelIsOpen();
    await showsLyrics(app);
    await app.click("[role=dialog] .selah-page-bar-actions button:last-child");
    await expect
      .poll(async () => (await app.find("[role=dialog]")).length)
      .toBe(0);
    await showsRecentVersion(app);
    await showsMembers(app);
    await showsSearch(app);
    await showsNewWork(app);
    await showsPerson(app, credited);
    await showsScore(app, score);
    await app.open(invitation);
    expect(await app.valueOf("input[name=email]")).toBe(invited);
    await app.open("/");

    await app.click("header form button");
    await atSignIn(app);
    expect(await app.find("main li")).toHaveLength(0);
  } catch (error) {
    await app.attachScreen();
    throw error;
  } finally {
    await app.quit();
  }

  await opensSignedOut();
});

test("signs a member in to the Tauri App with a passkey in the system browser", async ({
  page,
  baseURL,
}: {
  readonly page: Page;
  readonly baseURL: string | undefined;
}) => {
  test.skip(
    server !== baseURL,
    "A passkey works only at the public URL, so SELAH_APP_SERVER must be SELAH_URL",
  );
  test.setTimeout(240_000);
  const member = `e2e-app-passkey-${Date.now()}@selah.test`;
  await setPassword(page, setupLink(member));
  await signIn(page, member);
  await addDevice(await webauthn(page));
  await openSettings(page);
  await addPasskey(page, "手機");
  await signOut(page);

  await openSignInPage();
  await page.goto(lastOpened());
  await signInWithPasskey(page);
  const link = await allowApp(page);

  const app = await startApp();
  try {
    await handOver(app, link);
  } catch (error) {
    await app.attachScreen();
    throw error;
  } finally {
    await app.quit();
  }
});

test("completes a sensitive operation in the Tauri App after the member verified in the system browser", async ({
  page,
}: {
  readonly page: Page;
}) => {
  test.setTimeout(240_000);
  const member = `e2e-app-reauthentication-${Date.now()}@selah.test`;
  await setPassword(page, setupLink(member));
  await openSignInPage();
  await page.goto(lastOpened());
  await signIn(page, member);
  const link = await allowApp(page);

  const app = await startApp();
  try {
    await handOver(app, link);
    endRecentAuthentication(member);
    await app.open("/settings");
    await app.click("main form button[type=submit]");
    await app.click("[role=dialog] form button[type=submit]");
    await expect.poll(lastOpened).toContain("&reauthenticate");

    // Without this page between them, the browser only changes the fragment of the sign-in page and does not load it.
    await page.goto("about:blank");
    await page.goto(lastOpened());
    await page.getByRole("button", { name: "驗證並返回 App" }).click();
    await verifyWithPassword(page);
    openLink(await appLink(page));

    // The key of the enrolment, which the App asked for before the member verified.
    await expect
      .poll(async () => (await app.find("main dl dd")).length, {
        timeout: 30_000,
      })
      .toBe(1);
    expect(await app.find("[role=dialog]")).toHaveLength(0);
  } catch (error) {
    await app.attachScreen();
    throw error;
  } finally {
    await app.quit();
  }
});
