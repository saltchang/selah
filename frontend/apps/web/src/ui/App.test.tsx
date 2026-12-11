import type { AppErrorKind, Result } from "@selah/core/application/result";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { activate } from "@selah/i18n";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { App, type IdentityActions } from "./App";
import type { AuthorizeAppAction } from "./AppSignIn";
import type { ListMusicWorks } from "./MusicWorkList";

const work = (n: number): MusicWorkSummary => ({
  id: `w${n}`,
  title: `Work ${n}`,
  versionCount: n,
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
const signedIn: IdentityActions = {
  setPassword: done,
  signIn: done,
  signOut: done,
};
const unauthenticated: ListMusicWorks = failing("unauthenticated");

const show = (
  listMusicWorks: ListMusicWorks,
  identity: Partial<IdentityActions> = {},
  setupToken: string | null = null,
  authorizeApp: AuthorizeAppAction | null = null,
) =>
  render(
    <App
      listMusicWorks={listMusicWorks}
      identity={{ ...signedIn, ...identity }}
      setupToken={setupToken}
      authorizeApp={authorizeApp}
    />,
  );

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => activate("zh-Hant-TW"));
afterEach(cleanup);

test("shows the first page and loads the next page", async () => {
  show(listing(pages));

  expect(await screen.findByText("Work 2 · 2 個版本")).toBeDefined();
  expect(screen.queryByText(/Work 3/)).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "載入更多" }));

  expect(await screen.findByText("Work 3 · 3 個版本")).toBeDefined();
  expect(screen.queryByRole("button", { name: "載入更多" })).toBeNull();
});

test("switches the page to English without reloading", async () => {
  show(listing(pages));
  expect(screen.getByRole("heading", { level: 1, name: "作品" })).toBeDefined();

  fireEvent.change(screen.getByRole("combobox", { name: "語言" }), {
    target: { value: "en" },
  });

  expect(
    await screen.findByRole("heading", { level: 1, name: "Music works" }),
  ).toBeDefined();
  expect(await screen.findByText("Work 1 · 1 version")).toBeDefined();
  expect(document.documentElement.lang).toBe("en");
});

test("says when there are no music works", async () => {
  show(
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
  show(() => Promise.resolve(results.shift()!));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  fireEvent.click(screen.getByRole("button", { name: "再試一次" }));

  expect(await screen.findByText("Work 1 · 1 個版本")).toBeDefined();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("shows the sign-in page to a visitor, and the list after sign-in", async () => {
  const lists = [unauthenticated, listing(pages)];
  const signIns: (readonly string[])[] = [];
  show((cursor) => lists.shift()!(cursor), {
    signIn: (...credentials: readonly string[]) => {
      signIns.push(credentials);
      return done();
    },
  });

  expect(
    await screen.findByRole("heading", { level: 1, name: "登入" }),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: "登出" })).toBeNull();
  fill("Email", "admin@selah.test");
  fill("密碼", "correct horse battery");
  fireEvent.click(screen.getByRole("button", { name: "登入" }));

  expect(await screen.findByText("Work 1 · 1 個版本")).toBeDefined();
  expect(signIns).toEqual([["admin@selah.test", "correct horse battery"]]);
});

test.each<[AppErrorKind, string]>([
  ["unauthenticated", "Email 與密碼不相符。"],
  ["rateLimited", "嘗試太多次。請 15 分鐘後再試。"],
])("keeps the email and says why a %s sign-in failed", async (kind, why) => {
  show(unauthenticated, { signIn: failing(kind) });
  await screen.findByRole("heading", { level: 1, name: "登入" });

  fill("Email", "admin@selah.test");
  fill("密碼", "wrong password!");
  fireEvent.click(screen.getByRole("button", { name: "登入" }));

  expect((await screen.findByRole("alert")).textContent).toBe(why);
  expect(screen.getByLabelText<HTMLInputElement>("Email").value).toBe(
    "admin@selah.test",
  );
});

test("sets the password of a setup link, then asks the member to sign in", async () => {
  const sets: (readonly string[])[] = [];
  show(
    unauthenticated,
    {
      setPassword: (...args: readonly string[]) => {
        sets.push(args);
        return done();
      },
    },
    "t1",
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
  show(unauthenticated, { signIn: failing("unauthenticated") }, "t1");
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
  show(unauthenticated, { setPassword: failing("notFound") }, "t1");

  fill("新密碼", "correct horse battery");
  fireEvent.click(screen.getByRole("button", { name: "設定密碼" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "這個設定連結已使用過，或已超過 30 分鐘。請向維運者索取新的連結。",
  );
  expect(screen.getByLabelText("新密碼")).toBeDefined();
});

test.each<[string, IdentityActions["signOut"]]>([
  ["signs out", done],
  ["treats an ended session as signed out", failing("unauthenticated")],
])("%s and shows the sign-in page", async (_name, signOut) => {
  show(listing(pages), { signOut });
  await screen.findByText("Work 1 · 1 個版本");

  fireEvent.click(screen.getByRole("button", { name: "登出" }));

  expect(
    await screen.findByRole("heading", { level: 1, name: "登入" }),
  ).toBeDefined();
  expect(screen.queryByText(/Work 1/)).toBeNull();
});

test("stays signed in and says why when sign-out fails", async () => {
  show(listing(pages), { signOut: failing("unavailable") });
  await screen.findByText("Work 1 · 1 個版本");

  fireEvent.click(screen.getByRole("button", { name: "登出" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  expect(screen.getByText("Work 1 · 1 個版本")).toBeDefined();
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
  show(listing(pages), {}, null, authorizing({ ok: true, value: appLink }));

  fireEvent.click(screen.getByRole("button", { name: "允許 App 登入" }));

  expect(
    (await screen.findByRole("link", { name: "開啟 selah App" })).getAttribute(
      "href",
    ),
  ).toBe(appLink);
  expect(screen.queryByText(/Work 1/)).toBeNull();
});

test("asks a visitor to sign in before it authorizes the App", async () => {
  show(
    unauthenticated,
    {},
    null,
    authorizing(
      { ok: false, error: { kind: "unauthenticated" } },
      { ok: true, value: appLink },
    ),
  );

  fireEvent.click(screen.getByRole("button", { name: "允許 App 登入" }));
  await screen.findByRole("heading", { level: 1, name: "登入" });
  fill("Email", "admin@selah.test");
  fill("密碼", "correct horse battery");
  fireEvent.click(screen.getByRole("button", { name: "登入" }));
  fireEvent.click(await screen.findByRole("button", { name: "允許 App 登入" }));

  expect(
    await screen.findByRole("link", { name: "開啟 selah App" }),
  ).toBeDefined();
});

test("says why the App could not be authorized", async () => {
  show(
    listing(pages),
    {},
    null,
    authorizing({ ok: false, error: { kind: "unavailable" } }),
  );

  fireEvent.click(screen.getByRole("button", { name: "允許 App 登入" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  expect(screen.getByRole("button", { name: "允許 App 登入" })).toBeDefined();
});
