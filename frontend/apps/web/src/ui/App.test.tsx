import type { AppSignInRequest } from "@selah/core/application/identity";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import type { TotpGateway } from "@selah/core/application/totp";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { activate } from "@selah/i18n";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { webApp } from "./App";
import type { IdentityActions } from "./routes";
import type { AuthorizeAppAction } from "./AppSignIn";
import type { LibraryActions, ListMusicWorks } from "./MusicWorkList";

const work = (n: number): MusicWorkSummary => ({
  id: `w${n}`,
  title: `Work ${n}`,
  versionCount: n,
  revision: 1,
});

const pages: Record<string, Awaited<ReturnType<ListMusicWorks>>> = {
  first: { ok: true, value: { items: [work(1), work(2)], nextCursor: "w2" } },
  w2: { ok: true, value: { items: [work(3)], nextCursor: null } },
};

const listing =
  (byCursor: Readonly<typeof pages>): ListMusicWorks =>
  (cursor) =>
    Promise.resolve(
      byCursor[cursor ?? "first"] ?? {
        ok: false,
        error: { kind: "unexpected" },
      },
    );

const done = () => Promise.resolve({ ok: true as const, value: null });
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });
const offers = (signInLink: boolean) => () =>
  Promise.resolve({ ok: true as const, value: { signInLink } });
const accepts = () =>
  Promise.resolve({ ok: true as const, value: "signedIn" as const });
const linkAccepts = (app: AppSignInRequest | null) =>
  Promise.resolve({
    ok: true as const,
    value: { next: "signedIn" as const, app },
  });
const totp: TotpGateway = {
  status: failing("unexpected"),
  enrol: failing("unexpected"),
  activate: failing("unexpected"),
  deactivate: failing("unexpected"),
  regenerateRecoveryCodes: failing("unexpected"),
};
const signedIn: IdentityActions = {
  setPassword: done,
  signIn: accepts,
  finishSignIn: failing("unexpected"),
  signOut: done,
  listSignInProviders: () => Promise.resolve({ ok: true, value: [] }),
  signInMethods: offers(false),
  requestSignInLink: done,
  signInWithLink: () => linkAccepts(null),
};
const withGoogle: Partial<IdentityActions> = {
  listSignInProviders: () => Promise.resolve({ ok: true, value: ["google"] }),
};
const unauthenticated: ListMusicWorks = failing("unauthenticated");

const writes: Omit<LibraryActions, "list"> = {
  get: failing("unexpected"),
  create: failing("unexpected"),
  update: failing("unexpected"),
  scoreFiles: {
    versions: failing("unexpected"),
    upload: failing("unexpected"),
    read: failing("unexpected"),
  },
  offline: {
    save: failing("unexpected"),
    works: () => Promise.resolve({ ok: true, value: [] }),
    scoreFiles: {
      versions: failing("unexpected"),
      upload: null,
      read: failing("unexpected"),
    },
  },
};

const appRequest: AppSignInRequest = {
  codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  state: "s1",
};

interface Arrival {
  readonly path?: string;
  readonly setup?: string;
  readonly signInLink?: string;
  readonly signInFailed?: boolean;
  readonly authorizeApp?: AuthorizeAppAction;
  readonly appSignIn?: AppSignInRequest | null;
}

const appSignInPath = ({ codeChallenge, state }: AppSignInRequest) =>
  `/app-sign-in#${new URLSearchParams({ code_challenge: codeChallenge, state }).toString()}`;

const pathOf = (arrival: Arrival): string => {
  if (arrival.path !== undefined) return arrival.path;
  if (arrival.setup !== undefined) return "/setup-password";
  if (arrival.signInLink !== undefined) return "/sign-in-link";
  if (arrival.signInFailed === true) return "/sign-in-failed";
  const app =
    arrival.appSignIn === undefined
      ? arrival.authorizeApp
        ? appRequest
        : null
      : arrival.appSignIn;
  return app === null ? "/" : appSignInPath(app);
};

const show = async (
  list: ListMusicWorks,
  identity: Partial<IdentityActions> = {},
  arrival: Arrival = {},
  library: Partial<LibraryActions> = {},
) => {
  window.history.replaceState(null, "", pathOf(arrival));
  const view = render(
    await webApp({
      library: { list, ...writes, ...library },
      totp,
      identity: { ...signedIn, ...identity },
      setupToken: arrival.setup ?? null,
      signInLinkToken: arrival.signInLink ?? null,
      authorizeApp: arrival.authorizeApp ?? failing("unexpected"),
      offer: null,
    }),
  );
  await screen.findByRole("heading", { level: 1 });
  return view;
};

// The text of a work in the list: its title and the number of its versions, which are in separate elements.
const workText =
  (text: string) =>
  (
    _content: string,
    element: Readonly<{ tagName: string; textContent: string | null }> | null,
  ) =>
    element?.tagName === "P" && element.textContent === text;

const fill = (label: string, value: string) =>
  fireEvent.change(
    screen.getByLabelText((content) => content.startsWith(label)),
    {
      target: { value },
    },
  );

const signInWithPassword = () => {
  fill("Email", "admin@selah.test");
  fill("密碼", "correct horse battery");
  fireEvent.click(screen.getByRole("button", { name: "登入" }));
};

beforeEach(() => activate("zh-Hant-TW"));
afterEach(cleanup);

test("shows the first page and loads the next page", async () => {
  await show(listing(pages));

  expect(await screen.findByText(workText("Work 2 · 2 個版本"))).toBeDefined();
  expect(screen.queryByText(/Work 3/)).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "載入更多" }));

  expect(await screen.findByText(workText("Work 3 · 3 個版本"))).toBeDefined();
  expect(screen.queryByRole("button", { name: "載入更多" })).toBeNull();
});

test("switches the page to English without reloading", async () => {
  await show(listing(pages));
  expect(screen.getByRole("heading", { level: 1, name: "作品" })).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: /語言/ }));
  fireEvent.click(await screen.findByRole("option", { name: "English" }));

  expect(
    await screen.findByRole("heading", { level: 1, name: "Music works" }),
  ).toBeDefined();
  expect(await screen.findByText(workText("Work 1 · 1 version"))).toBeDefined();
  expect(document.documentElement.lang).toBe("en");
});

test("shows the title and the loading state while the first page loads", async () => {
  await show(() => new Promise(() => {}));

  expect(screen.getByRole("heading", { level: 1, name: "作品" })).toBeDefined();
  expect(await screen.findByText("正在載入作品…")).toBeDefined();
});

test("says when there are no music works", async () => {
  await show(
    listing({
      first: { ok: true, value: { items: [], nextCursor: null } },
    }),
  );

  expect(await screen.findByText("還沒有作品。")).toBeDefined();
});

test("shows a translated error and retries the first page", async () => {
  const results: Awaited<ReturnType<ListMusicWorks>>[] = [
    { ok: false, error: { kind: "unavailable", requestId: "r1" } },
    pages["first"]!,
  ];
  await show(() => Promise.resolve(results.shift()!));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  fireEvent.click(screen.getByRole("button", { name: "再試一次" }));

  expect(await screen.findByText(workText("Work 1 · 1 個版本"))).toBeDefined();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("shows the sign-in page to a visitor, and the list after sign-in", async () => {
  const lists = [unauthenticated, listing(pages)];
  const signIns: (readonly string[])[] = [];
  await show((cursor) => lists.shift()!(cursor), {
    signIn: (...credentials: readonly string[]) => {
      signIns.push(credentials);
      return accepts();
    },
  });

  expect(
    await screen.findByRole("heading", { level: 1, name: "登入" }),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: "登出" })).toBeNull();
  fill("Email", "admin@selah.test");
  fill("密碼", "correct horse battery");
  fireEvent.click(screen.getByRole("button", { name: "登入" }));

  expect(await screen.findByText(workText("Work 1 · 1 個版本"))).toBeDefined();
  expect(signIns).toEqual([["admin@selah.test", "correct horse battery"]]);
});

test.each<[AppErrorKind, string]>([
  ["unauthenticated", "Email 與密碼不相符。"],
  ["rateLimited", "嘗試太多次。請 15 分鐘後再試。"],
])("keeps the email and says why a %s sign-in failed", async (kind, why) => {
  await show(unauthenticated, { signIn: failing(kind) });
  await screen.findByRole("heading", { level: 1, name: "登入" });

  fill("Email", "admin@selah.test");
  fill("密碼", "wrong password!");
  fireEvent.click(screen.getByRole("button", { name: "登入" }));

  expect((await screen.findByRole("alert")).textContent).toBe(why);
  expect(screen.getByLabelText<HTMLInputElement>(/^Email/).value).toBe(
    "admin@selah.test",
  );
});

test("sets the password of a setup link, then asks the member to sign in", async () => {
  const sets: (readonly string[])[] = [];
  await show(
    unauthenticated,
    {
      setPassword: (...args: readonly string[]) => {
        sets.push(args);
        return done();
      },
    },
    { setup: "t1" },
  );

  fill("新密碼", "correct horse battery");
  fireEvent.click(screen.getByRole("button", { name: "設定密碼" }));

  expect((await screen.findByRole("status")).textContent).toBe(
    "密碼已設定。請用這組密碼登入。",
  );
  expect(screen.getByRole("heading", { level: 1, name: "登入" })).toBeDefined();
  expect(sets).toEqual([["t1", "correct horse battery"]]);
});

test("stops saying that the password is set once a sign-in fails", async () => {
  await show(
    unauthenticated,
    { signIn: failing("unauthenticated") },
    { setup: "t1" },
  );
  fill("新密碼", "correct horse battery");
  fireEvent.click(screen.getByRole("button", { name: "設定密碼" }));
  await screen.findByRole("status");

  fill("Email", "admin@selah.test");
  fill("密碼", "wrong password!");
  fireEvent.click(screen.getByRole("button", { name: "登入" }));

  await screen.findByRole("alert");
  expect(screen.queryByRole("status")).toBeNull();
});

test("says that a used or expired setup link cannot set a password", async () => {
  await show(
    unauthenticated,
    { setPassword: failing("notFound") },
    { setup: "t1" },
  );

  fill("新密碼", "correct horse battery");
  fireEvent.click(screen.getByRole("button", { name: "設定密碼" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "這個設定連結已使用過，或已超過 30 分鐘。請向維運者索取新的連結。",
  );
  expect(screen.getByLabelText(/^新密碼/)).toBeDefined();
});

test.each<[string, IdentityActions["signOut"]]>([
  ["signs out", done],
  ["treats an ended session as signed out", failing("unauthenticated")],
  ["treats a revoked session as signed out", failing("sessionRevoked")],
])("%s and shows the sign-in page", async (_name, signOut) => {
  await show(listing(pages), { signOut });
  await screen.findByText(workText("Work 1 · 1 個版本"));

  fireEvent.click(screen.getByRole("button", { name: "登出" }));

  expect(
    await screen.findByRole("heading", { level: 1, name: "登入" }),
  ).toBeDefined();
  expect(screen.queryByText(/Work 1/)).toBeNull();
});

test("stays signed in and says why when sign-out fails", async () => {
  await show(listing(pages), { signOut: failing("unavailable") });
  await screen.findByText(workText("Work 1 · 1 個版本"));

  fireEvent.click(screen.getByRole("button", { name: "登出" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  expect(screen.getByText(workText("Work 1 · 1 個版本"))).toBeDefined();
});

const appLink = "selah://app-sign-in?code=c1&state=s1";
const authorizing =
  (...results: readonly Result<string>[]): AuthorizeAppAction =>
  () => {
    const [result, ...rest] = results;
    results = rest.length > 0 ? rest : results;
    return Promise.resolve(result!);
  };

test("hands the App authorization code to the App through a link", async () => {
  await show(
    listing(pages),
    {},
    {
      authorizeApp: authorizing({ ok: true, value: appLink }),
    },
  );

  fireEvent.click(screen.getByRole("button", { name: "允許 App 登入" }));

  expect(
    (await screen.findByRole("link", { name: "開啟 selah App" })).getAttribute(
      "href",
    ),
  ).toBe(appLink);
  expect(screen.queryByText(/Work 1/)).toBeNull();
});

test("shows the sign-in page first when the session of the browser's cookie ended, then asks once to allow the App (#133)", async () => {
  const requests: AppSignInRequest[] = [];
  const lists = [unauthenticated, listing(pages)];
  await show(
    (cursor) => lists.shift()!(cursor),
    {},
    {
      authorizeApp: (request) => {
        requests.push(request);
        return Promise.resolve({ ok: true, value: appLink });
      },
    },
  );

  expect(
    await screen.findByRole("heading", { level: 1, name: "登入" }),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: "允許 App 登入" })).toBeNull();
  signInWithPassword();
  fireEvent.click(await screen.findByRole("button", { name: "允許 App 登入" }));

  expect(
    await screen.findByRole("link", { name: "開啟 selah App" }),
  ).toBeDefined();
  expect(requests).toEqual([appRequest]);
  expect(window.location.pathname).toBe("/app-sign-in");
});

test("shows only a loading state until it knows whether the member is signed in (#133)", async () => {
  window.history.replaceState(null, "", appSignInPath(appRequest));
  render(
    await webApp({
      library: { list: () => new Promise(() => {}), ...writes },
      totp,
      identity: signedIn,
      setupToken: null,
      signInLinkToken: null,
      authorizeApp: failing("unexpected"),
      offer: null,
    }),
  );

  expect((await screen.findByRole("status")).textContent).toBe(
    "正在確認登入狀態…",
  );
  expect(screen.queryByRole("button", { name: "允許 App 登入" })).toBeNull();
});

test("offers to allow the App when it cannot check the session (#133)", async () => {
  await show(failing("unavailable"), {}, { appSignIn: appRequest });

  expect(screen.getByRole("button", { name: "允許 App 登入" })).toBeDefined();
});

test.each([
  ["returns to the tab", ["visibilitychange"]],
  ["is online again", ["offline", "online"]],
])(
  "keeps the link to the App after a failed session check when the member %s (#133)",
  async (_when: string, events: readonly string[]) => {
    let checks = 0;
    await show(
      () => {
        checks += 1;
        return failing("unavailable")();
      },
      {},
      { authorizeApp: () => Promise.resolve({ ok: true, value: appLink }) },
    );
    fireEvent.click(screen.getByRole("button", { name: "允許 App 登入" }));
    await screen.findByRole("link", { name: "開啟 selah App" });

    await act(async () => {
      for (const event of events) window.dispatchEvent(new Event(event));
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(checks).toBe(1);
    expect(screen.getByRole("link", { name: "開啟 selah App" })).toBeDefined();
  },
);

test.each<AppErrorKind>(["unauthenticated", "sessionRevoked"])(
  "asks the member to sign in when the session ends before the member allows the App: %s (#133)",
  async (kind) => {
    await show(
      listing(pages),
      {},
      {
        authorizeApp: authorizing(
          { ok: false, error: { kind } },
          { ok: true, value: appLink },
        ),
      },
    );

    fireEvent.click(screen.getByRole("button", { name: "允許 App 登入" }));
    await screen.findByRole("heading", { level: 1, name: "登入" });
    signInWithPassword();
    fireEvent.click(
      await screen.findByRole("button", { name: "允許 App 登入" }),
    );

    expect(
      await screen.findByRole("link", { name: "開啟 selah App" }),
    ).toBeDefined();
    expect(window.location.pathname).toBe("/app-sign-in");
  },
);

test("says why the App could not be authorized", async () => {
  await show(
    listing(pages),
    {},
    {
      authorizeApp: authorizing({ ok: false, error: { kind: "unavailable" } }),
    },
  );

  fireEvent.click(screen.getByRole("button", { name: "允許 App 登入" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  expect(screen.getByRole("button", { name: "允許 App 登入" })).toBeDefined();
});

test("carries the App sign-in request through Google", async () => {
  await show(unauthenticated, withGoogle, { appSignIn: appRequest });

  const google = await screen.findByRole("link", { name: "以 Google 登入" });

  expect(google.getAttribute("href")).toBe(
    `/api/v1/sign-in/google?code_challenge=${appRequest.codeChallenge}&state=s1`,
  );
});

test("carries the App sign-in request through a sign-in link", async () => {
  const requests: unknown[] = [];
  await show(
    unauthenticated,
    {
      signInMethods: offers(true),
      requestSignInLink: (email: string, app: AppSignInRequest | null) => {
        requests.push([email, app]);
        return done();
      },
    },
    { appSignIn: appRequest },
  );

  await requestLink();

  await screen.findByRole("status");
  expect(requests).toEqual([["admin@selah.test", appRequest]]);
});

test("asks the member to allow the App after a sign-in link that carried the App sign-in request", async () => {
  const requests: AppSignInRequest[] = [];
  await show(
    listing(pages),
    {
      signInWithLink: () => linkAccepts(appRequest),
    },
    {
      signInLink: "t1",
      appSignIn: null,
      authorizeApp: (request) => {
        requests.push(request);
        return Promise.resolve({ ok: true, value: appLink });
      },
    },
  );

  fireEvent.click(screen.getByRole("button", { name: "登入" }));
  const allow = await screen.findByRole("button", { name: "允許 App 登入" });
  expect(requests).toEqual([]);
  fireEvent.click(allow);

  expect(
    await screen.findByRole("link", { name: "開啟 selah App" }),
  ).toBeDefined();
  expect(requests).toEqual([appRequest]);
  expect(screen.queryByText(/Work 1/)).toBeNull();
});

test("offers Google on the sign-in page only when the server configured it", async () => {
  await show(unauthenticated, withGoogle);

  const google = await screen.findByRole("link", { name: "以 Google 登入" });
  expect(google.getAttribute("href")).toBe("/api/v1/sign-in/google");
});

test.each<[string, IdentityActions["listSignInProviders"]]>([
  ["no provider is configured", signedIn.listSignInProviders],
  ["the providers cannot be listed", failing("unavailable")],
])("offers only the password when %s", async (_name, listSignInProviders) => {
  await show(unauthenticated, { listSignInProviders });
  await screen.findByRole("heading", { level: 1, name: "登入" });
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(screen.queryByRole("link", { name: "以 Google 登入" })).toBeNull();
  expect(screen.getByRole("button", { name: "登入" })).toBeDefined();
});

test("says that a sign-in with Google failed at the home URL, and keeps the password sign-in", async () => {
  await show(unauthenticated, withGoogle, { signInFailed: true });

  expect((await screen.findByRole("alert")).textContent).toBe(
    "Google 登入失敗。Google 帳號的 email 必須是成員的 email。請稍後再試，或改用其他方式登入。",
  );
  expect(window.location.pathname).toBe("/");
  expect(screen.getByLabelText(/^密碼/)).toBeDefined();
  expect(
    await screen.findByRole("link", { name: "以 Google 登入" }),
  ).toBeDefined();
});

test("offers no sign-in link when the deployment has no SMTP", async () => {
  await show(unauthenticated);
  await screen.findByRole("heading", { level: 1, name: "登入" });

  expect(screen.queryByRole("button", { name: "寄登入連結給我" })).toBeNull();
});

// jsdom ignores formNoValidate, so these tests fill the password; the E2E test requests a link without one.
const requestLink = async () => {
  await screen.findByRole("heading", { level: 1, name: "登入" });
  fill("Email", "admin@selah.test");
  fill("密碼", "unused password");
  fireEvent.click(
    await screen.findByRole("button", { name: "寄登入連結給我" }),
  );
};

test("requests a sign-in link for the email", async () => {
  const requests: string[] = [];
  await show(unauthenticated, {
    signInMethods: offers(true),
    requestSignInLink: (email: string) => {
      requests.push(email);
      return done();
    },
  });
  await requestLink();

  expect((await screen.findByRole("status")).textContent).toBe(
    "如果這個 email 屬於一位成員，selah 會把登入連結寄到這個 email。請在 10 分鐘內用這個瀏覽器開啟連結。",
  );
  expect(requests).toEqual(["admin@selah.test"]);
});

test.each<[AppErrorKind, string]>([
  ["rateLimited", "這個 email 要求了太多次登入連結。請 1 小時後再試。"],
  ["invalid", "請輸入有效的 email。"],
])("says why a %s sign-in link request failed", async (kind, why) => {
  await show(unauthenticated, {
    signInMethods: offers(true),
    requestSignInLink: failing(kind),
  });

  await requestLink();

  expect((await screen.findByRole("alert")).textContent).toBe(why);
});

test("signs in with a sign-in link when the member presses the button", async () => {
  const tokens: string[] = [];
  await show(
    listing(pages),
    {
      signInWithLink: (token: string) => {
        tokens.push(token);
        return linkAccepts(null);
      },
    },
    { signInLink: "t1" },
  );

  expect(tokens).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "登入" }));

  expect(await screen.findByText(workText("Work 1 · 1 個版本"))).toBeDefined();
  expect(tokens).toEqual(["t1"]);
});

test("shows the sign-in page and says why when a sign-in link is unusable", async () => {
  await show(
    unauthenticated,
    { signInWithLink: failing("notFound") },
    { signInLink: "t1" },
  );

  fireEvent.click(screen.getByRole("button", { name: "登入" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "這個登入連結已使用過、已超過 10 分鐘、不是這個瀏覽器最新要求的連結，或屬於另一個瀏覽器。請在開啟連結的瀏覽器重新要求連結。",
  );
  expect(screen.getByLabelText(/^Email/)).toBeDefined();
});

test("stays on the sign-in link page and says why when the server cannot be reached", async () => {
  await show(
    unauthenticated,
    { signInWithLink: failing("unavailable") },
    { signInLink: "t1" },
  );

  fireEvent.click(screen.getByRole("button", { name: "登入" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  expect(
    screen.getByRole("heading", { level: 1, name: "以連結登入" }),
  ).toBeDefined();
});

const edit = async (title: string, typed: string) => {
  fireEvent.click(
    await screen.findByRole("button", { name: `修改「${title}」` }),
  );
  const form = screen.getByRole("form", { name: `修改「${title}」` });
  fireEvent.change(within(form).getByLabelText(/^標題/), {
    target: { value: typed },
  });
};

const created = { id: "w9", title: "New work", versionCount: 1, revision: 1 };

test("creates a work and keeps it in sight", async () => {
  const keys: string[] = [];
  const lists = [listing(pages), listing(pages)];
  await show(
    (cursor) => lists.shift()!(cursor),
    {},
    {},
    {
      create: (_title, key) => {
        keys.push(key);
        return Promise.resolve({ ok: true, value: created });
      },
    },
  );
  await screen.findByText(workText("Work 1 · 1 個版本"));

  fill("標題", "New work");
  fireEvent.click(screen.getByRole("button", { name: "新增" }));

  expect((await screen.findByRole("status")).textContent).toBe(
    "已新增「New work」。",
  );
  expect(
    within(
      screen.getByRole("region", { name: "在這個頁面新增的作品" }),
    ).getByText(workText("New work · 1 個版本")),
  ).toBeDefined();
  await waitFor(() => expect(lists).toHaveLength(0));
  expect(keys).toHaveLength(1);
});

test("keeps the created title in the message after a rename", async () => {
  const renamed = { ...created, title: "Grace", revision: 2 };
  await show(
    listing(pages),
    {},
    {},
    {
      create: () => Promise.resolve({ ok: true, value: created }),
      update: () => Promise.resolve({ ok: true, value: renamed }),
    },
  );
  await screen.findByText(workText("Work 1 · 1 個版本"));
  fill("標題", "New work");
  fireEvent.click(screen.getByRole("button", { name: "新增" }));

  await edit("New work", "Grace");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));

  expect(await screen.findByText(workText("Grace · 1 個版本"))).toBeDefined();
  expect(screen.getByRole("status").textContent).toBe("已新增「New work」。");
});

test("sends the same idempotency key again after a failed create", async () => {
  const keys: string[] = [];
  const answers = [
    { ok: false as const, error: { kind: "unavailable" as const } },
    { ok: true as const, value: created },
  ];
  await show(
    listing(pages),
    {},
    {},
    {
      create: (_title, key) => {
        keys.push(key);
        return Promise.resolve(answers.shift()!);
      },
    },
  );
  await screen.findByText(workText("Work 1 · 1 個版本"));

  fill("標題", "New work");
  fireEvent.click(screen.getByRole("button", { name: "新增" }));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  expect(screen.getByLabelText<HTMLInputElement>(/^標題/).value).toBe(
    "New work",
  );
  fireEvent.click(screen.getByRole("button", { name: "新增" }));

  await screen.findByRole("status");
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
});

test("changes the title of a work and shows the list again", async () => {
  const renamed = { ...work(1), title: "Grace", revision: 2 };
  const lists = [
    listing(pages),
    listing({
      ...pages,
      first: { ok: true, value: { items: [renamed], nextCursor: null } },
    }),
  ];
  const updates: unknown[] = [];
  await show(
    (cursor) => lists.shift()!(cursor),
    {},
    {},
    {
      update: (target, title) => {
        updates.push([target, title]);
        return Promise.resolve({ ok: true, value: renamed });
      },
    },
  );

  await edit("Work 1", "Grace");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));

  expect(await screen.findByText(workText("Grace · 1 個版本"))).toBeDefined();
  expect(screen.queryByRole("button", { name: "儲存" })).toBeNull();
  expect(updates).toEqual([[work(1), "Grace"]]);
});

test("reloads the list when someone else changed the work first", async () => {
  const lists = [listing(pages), listing(pages)];
  await show(
    (cursor) => lists.shift()!(cursor),
    {},
    {},
    {
      update: failing("conflict"),
    },
  );

  await edit("Work 1", "Grace");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "其他人在這段時間修改了它。頁面已顯示他們的修改，請再試一次。",
  );
  await waitFor(() => expect(lists).toHaveLength(0));
  expect(
    within(
      screen.getByRole("form", { name: "修改「Work 1」" }),
    ).getByLabelText<HTMLInputElement>(/^標題/).value,
  ).toBe("Grace");
});

test("reads back a created work that someone else changed first (#15)", async () => {
  const theirs = { ...created, title: "Theirs", revision: 2 };
  const revisions: number[] = [];
  await show(
    listing(pages),
    {},
    {},
    {
      create: () => Promise.resolve({ ok: true, value: created }),
      get: (id) =>
        Promise.resolve(
          id === created.id
            ? { ok: true, value: theirs }
            : { ok: false, error: { kind: "notFound" } },
        ),
      update: ({ revision }, title) => {
        revisions.push(revision);
        return Promise.resolve(
          revision === theirs.revision
            ? { ok: true, value: { ...theirs, title, revision: 3 } }
            : { ok: false, error: { kind: "conflict" } },
        );
      },
    },
  );
  await screen.findByText(workText("Work 1 · 1 個版本"));
  fill("標題", "New work");
  fireEvent.click(screen.getByRole("button", { name: "新增" }));

  await edit("New work", "Mine");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));
  const createdWorks = screen.getByRole("region", {
    name: "在這個頁面新增的作品",
  });
  expect(
    await within(createdWorks).findByText(workText("Theirs · 1 個版本")),
  ).toBeDefined();
  await within(createdWorks).findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));

  expect(
    await within(createdWorks).findByText(workText("Mine · 1 個版本")),
  ).toBeDefined();
  expect(revisions).toEqual([1, 2]);
});

test("says why it could not read back a work that someone else changed first", async () => {
  const reads: string[] = [];
  await show(
    listing(pages),
    {},
    {},
    {
      create: () => Promise.resolve({ ok: true, value: created }),
      get: (id) => {
        reads.push(id);
        return failing("unavailable")();
      },
      update: failing("conflict"),
    },
  );
  await screen.findByText(workText("Work 1 · 1 個版本"));
  fill("標題", "New work");
  fireEvent.click(screen.getByRole("button", { name: "新增" }));

  await edit("Work 1", "Grace");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));
  await screen.findByRole("alert");
  await edit("New work", "Mine");
  fireEvent.click(
    within(screen.getByRole("form", { name: "修改「New work」" })).getByRole(
      "button",
      { name: "儲存" },
    ),
  );

  await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
  const [readBack, conflict] = screen.getAllByRole("alert");
  expect(readBack?.textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  expect(conflict?.textContent).toBe(
    "其他人在這段時間修改了它。頁面已顯示他們的修改，請再試一次。",
  );
  expect(reads).toEqual([created.id]);
});

test.each<[AppErrorKind, string]>([
  ["forbidden", "你的權限角色不能做這件事。"],
  ["invalid", "請輸入 1 到 200 個字元的標題。"],
])("says why a %s change failed", async (kind, why) => {
  await show(listing(pages), {}, {}, { update: failing(kind) });

  await edit("Work 1", "Grace");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));

  expect((await screen.findByRole("alert")).textContent).toBe(why);
});

test("closes the edit form without a change", async () => {
  await show(listing(pages));

  fireEvent.click(
    await screen.findByRole("button", { name: "修改「Work 1」" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "取消" }));

  expect(screen.queryByRole("button", { name: "儲存" })).toBeNull();
});

const savedVersion = {
  id: "v1",
  catalogNumber: 7,
  scoreFiles: [{ id: "f1", scoreType: "staff", format: "pdf", size: 3 }],
} as const;

const drawsPage: LibraryActions["scoreFiles"]["read"] = (_id, label) => {
  const page = document.createElement("canvas");
  page.setAttribute("role", "img");
  page.setAttribute("aria-label", label(1));
  return Promise.resolve({ ok: true, value: [page] });
};

test("saves a work to the device and reads its score file from the device", async () => {
  const saved: MusicWorkSummary[] = [];
  const offline: LibraryActions["offline"] = {
    save: (work) => {
      saved.push(work);
      return done();
    },
    works: () =>
      Promise.resolve({
        ok: true,
        value: saved.map((work) => ({ work, versions: [savedVersion] })),
      }),
    scoreFiles: {
      versions: () => Promise.resolve({ ok: true, value: [savedVersion] }),
      upload: null,
      read: drawsPage,
    },
  };
  await show(listing(pages), {}, {}, { offline });

  fireEvent.click(
    await screen.findByRole("button", { name: "把「Work 1」存到裝置" }),
  );

  expect((await screen.findByRole("status")).textContent).toBe(
    "已把「Work 1」存到裝置。",
  );
  const device = await screen.findByRole("region", { name: "已存到裝置" });
  fireEvent.click(
    within(device).getByRole("button", { name: "「Work 1」已存的樂譜" }),
  );
  fireEvent.click(
    await within(device).findByRole("button", { name: "閱讀五線譜" }),
  );
  expect(
    await within(device).findByRole("img", { name: "第 1 頁" }),
  ).toBeDefined();
  expect(within(device).queryByRole("form")).toBeNull();
});

test("says that a work is not available offline when saving fails", async () => {
  await show(
    listing(pages),
    {},
    {},
    { offline: { ...writes.offline, save: failing("storageFailed") } },
  );

  fireEvent.click(
    await screen.findByRole("button", { name: "把「Work 1」存到裝置" }),
  );

  expect((await screen.findByRole("alert")).textContent).toBe(
    "「Work 1」無法離線使用。",
  );
  expect(screen.queryByRole("region", { name: "已存到裝置" })).toBeNull();
});

test("says why the device cannot list the saved works", async () => {
  await show(
    listing(pages),
    {},
    {},
    { offline: { ...writes.offline, works: failing("storageFailed") } },
  );

  expect((await screen.findByRole("alert")).textContent).toBe(
    "這台裝置無法儲存 selah 的離線資料。",
  );
});

test("shows the sign-in page when the server revoked the session", async () => {
  await show(failing("sessionRevoked"));

  expect(
    await screen.findByRole("heading", { level: 1, name: "登入" }),
  ).toBeDefined();
});

test("shows a page with a link home at a URL that has no screen", async () => {
  await show(listing(pages), {}, { path: "/no-such-page" });

  expect(
    await screen.findByRole("heading", { level: 1, name: "找不到頁面" }),
  ).toBeDefined();
  fireEvent.click(screen.getByRole("link", { name: "回首頁" }));

  const heading = await screen.findByRole("heading", {
    level: 1,
    name: "作品",
  });
  expect(window.location.pathname).toBe("/");
  expect(document.activeElement).toBe(heading);
});

test("keeps the focus where it is when the client opens", async () => {
  await show(listing(pages));

  await screen.findByText(workText("Work 1 · 1 個版本"));
  expect(document.activeElement).toBe(document.body);
});

test.each([
  ["/app-sign-in#state=s1", "an App sign-in link without a code challenge"],
  ["/setup-password", "a setup page without a token"],
  ["/sign-in-link", "a sign-in link page without a token"],
])("shows the list at %s, %s", async (path) => {
  await show(listing(pages), {}, { path });

  expect(
    await screen.findByRole("heading", { level: 1, name: "作品" }),
  ).toBeDefined();
  expect(window.location.pathname).toBe("/");
});

test("opens the page of the setup link at its own URL", async () => {
  await show(unauthenticated, {}, { setup: "t1" });

  expect(
    await screen.findByRole("heading", { level: 1, name: "設定密碼" }),
  ).toBeDefined();
  expect(window.location.pathname).toBe("/setup-password");
});
