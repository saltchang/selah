import type { AppErrorKind } from "@selah/core/application/result";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { activate } from "@selah/i18n";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { App, type IdentityActions } from "./App";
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
const signedIn: IdentityActions = {
  setPassword: done,
  signIn: done,
  signOut: done,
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
};

const show = (
  list: ListMusicWorks,
  identity: Partial<IdentityActions> = {},
  setupToken: string | null = null,
  library: Partial<LibraryActions> = {},
) =>
  render(
    <App
      library={{ list, ...writes, ...library }}
      identity={{ ...signedIn, ...identity }}
      setupToken={setupToken}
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

const edit = async (title: string, typed: string) => {
  fireEvent.click(
    await screen.findByRole("button", { name: `修改「${title}」` }),
  );
  const form = screen.getByRole("form", { name: `修改「${title}」` });
  fireEvent.change(within(form).getByLabelText("標題"), {
    target: { value: typed },
  });
};

const created = { id: "w9", title: "New work", versionCount: 1, revision: 1 };

test("creates a work and keeps it in sight", async () => {
  const keys: string[] = [];
  const lists = [listing(pages), listing(pages)];
  show((cursor) => lists.shift()!(cursor), {}, null, {
    create: (_title, key) => {
      keys.push(key);
      return Promise.resolve({ ok: true, value: created });
    },
  });
  await screen.findByText("Work 1 · 1 個版本");

  fill("標題", "New work");
  fireEvent.click(screen.getByRole("button", { name: "新增" }));

  expect((await screen.findByRole("status")).textContent).toBe(
    "已新增「New work」。",
  );
  expect(
    within(
      screen.getByRole("region", { name: "在這個頁面新增的作品" }),
    ).getByText("New work · 1 個版本"),
  ).toBeDefined();
  await waitFor(() => expect(lists).toHaveLength(0));
  expect(keys).toHaveLength(1);
});

test("keeps the created title in the message after a rename", async () => {
  const renamed = { ...created, title: "Grace", revision: 2 };
  show(listing(pages), {}, null, {
    create: () => Promise.resolve({ ok: true, value: created }),
    update: () => Promise.resolve({ ok: true, value: renamed }),
  });
  await screen.findByText("Work 1 · 1 個版本");
  fill("標題", "New work");
  fireEvent.click(screen.getByRole("button", { name: "新增" }));

  await edit("New work", "Grace");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));

  expect(await screen.findByText("Grace · 1 個版本")).toBeDefined();
  expect(screen.getByRole("status").textContent).toBe("已新增「New work」。");
});

test("sends the same idempotency key again after a failed create", async () => {
  const keys: string[] = [];
  const answers = [
    { ok: false as const, error: { kind: "unavailable" as const } },
    { ok: true as const, value: created },
  ];
  show(listing(pages), {}, null, {
    create: (_title, key) => {
      keys.push(key);
      return Promise.resolve(answers.shift()!);
    },
  });
  await screen.findByText("Work 1 · 1 個版本");

  fill("標題", "New work");
  fireEvent.click(screen.getByRole("button", { name: "新增" }));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  expect(screen.getByLabelText<HTMLInputElement>("標題").value).toBe(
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
  show((cursor) => lists.shift()!(cursor), {}, null, {
    update: (target, title) => {
      updates.push([target, title]);
      return Promise.resolve({ ok: true, value: renamed });
    },
  });

  await edit("Work 1", "Grace");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));

  expect(await screen.findByText("Grace · 1 個版本")).toBeDefined();
  expect(screen.queryByRole("button", { name: "儲存" })).toBeNull();
  expect(updates).toEqual([[work(1), "Grace"]]);
});

test("reloads the list when someone else changed the work first", async () => {
  const lists = [listing(pages), listing(pages)];
  show((cursor) => lists.shift()!(cursor), {}, null, {
    update: failing("conflict"),
  });

  await edit("Work 1", "Grace");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "其他人在這段時間修改了它。頁面已顯示他們的修改，請再試一次。",
  );
  await waitFor(() => expect(lists).toHaveLength(0));
  expect(
    within(
      screen.getByRole("form", { name: "修改「Work 1」" }),
    ).getByLabelText<HTMLInputElement>("標題").value,
  ).toBe("Grace");
});

test("reads back a created work that someone else changed first (#15)", async () => {
  const theirs = { ...created, title: "Theirs", revision: 2 };
  const revisions: number[] = [];
  show(listing(pages), {}, null, {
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
  });
  await screen.findByText("Work 1 · 1 個版本");
  fill("標題", "New work");
  fireEvent.click(screen.getByRole("button", { name: "新增" }));

  await edit("New work", "Mine");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));
  const createdWorks = screen.getByRole("region", {
    name: "在這個頁面新增的作品",
  });
  expect(
    await within(createdWorks).findByText("Theirs · 1 個版本"),
  ).toBeDefined();
  await within(createdWorks).findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));

  expect(
    await within(createdWorks).findByText("Mine · 1 個版本"),
  ).toBeDefined();
  expect(revisions).toEqual([1, 2]);
});

test("says why it could not read back a work that someone else changed first", async () => {
  const reads: string[] = [];
  show(listing(pages), {}, null, {
    create: () => Promise.resolve({ ok: true, value: created }),
    get: (id) => {
      reads.push(id);
      return failing("unavailable")();
    },
    update: failing("conflict"),
  });
  await screen.findByText("Work 1 · 1 個版本");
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
  show(listing(pages), {}, null, { update: failing(kind) });

  await edit("Work 1", "Grace");
  fireEvent.click(screen.getByRole("button", { name: "儲存" }));

  expect((await screen.findByRole("alert")).textContent).toBe(why);
});

test("closes the edit form without a change", async () => {
  show(listing(pages));

  fireEvent.click(
    await screen.findByRole("button", { name: "修改「Work 1」" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "取消" }));

  expect(screen.queryByRole("button", { name: "儲存" })).toBeNull();
});
