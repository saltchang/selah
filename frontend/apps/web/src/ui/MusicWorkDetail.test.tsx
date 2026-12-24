import type { AppErrorKind } from "@selah/core/application/result";
import type { MusicWork, MusicWorkSummary } from "@selah/core/domain/library";
import type { Role } from "@selah/core/domain/role";
import { undescribedVersion } from "@selah/core/domain/undescribedVersion";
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
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { webApp } from "./App";
import type { LibraryActions } from "./MusicWorkList";
import { refusedPasskeys } from "./testPasskeys";
import { noReauthentication } from "./testReauthentication";
import { refusedMembership } from "./testMembership";
import { noLinks } from "./testLinks";
import { noPeople } from "./testPeople";
import { refusedTotp } from "./testTotp";
import { noRecentVersions } from "./testRecentVersions";

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });
const never = () => new Promise<never>(() => {});

const hymn: MusicWork = {
  id: "w1",
  title: "Work 1",
  versionCount: 2,
  revision: 1,
  subtitle: "A sample hymn",
  year: 1779,
  background: "First <b>paragraph</b>.\n\nSecond paragraph.",
  interpretation: "What it says.",
};
const summary: MusicWorkSummary = {
  id: hymn.id,
  title: hymn.title,
  versionCount: hymn.versionCount,
  revision: hymn.revision,
};
const versions = [
  { ...undescribedVersion, id: "v1", catalogNumber: 101, scoreFiles: [] },
  { ...undescribedVersion, id: "v2", catalogNumber: 215, scoreFiles: [] },
];

const readable: LibraryActions = {
  list: () => ok({ items: [summary], nextCursor: null }),
  get: () => ok(hymn),
  search: failing("unexpected"),
  suggest: failing("unexpected"),
  searchFilters: failing("unexpected"),
  create: failing("unexpected"),
  update: failing("unexpected"),
  remove: failing("unexpected"),
  version: {
    get: failing("unexpected"),
    create: failing("unexpected"),
    update: failing("unexpected"),
    remove: failing("unexpected"),
  },
  recentVersions: noRecentVersions,
  links: noLinks,
  people: noPeople,
  role: () => ok<Role>("editor"),
  scoreFiles: {
    versions: () => ok(versions),
    upload: failing("unexpected"),
    read: failing("unexpected"),
    download: failing("unexpected"),
  },
  offline: {
    save: failing("unexpected"),
    works: () => ok([]),
    versions: failing("unexpected"),
  },
};

const show = async (
  library: Partial<LibraryActions> = {},
  path = "/works/w1",
) => {
  window.history.replaceState(null, "", path);
  const done = () => ok(null);
  render(
    await webApp({
      library: { ...readable, ...library },
      totp: refusedTotp,
      passkeys: refusedPasskeys,
      reauthentication: noReauthentication,
      membership: refusedMembership,
      identity: {
        setPassword: done,
        signIn: () => ok("signedIn" as const),
        finishSignIn: () => ok(0),
        signOut: done,
        listSignInProviders: () => ok([]),
        signInMethods: () => ok({ signInLink: false, passkey: false }),
        requestSignInLink: done,
        signInWithLink: () => ok({ next: "signedIn" as const, app: null }),
        signInWithPasskey: failing("unexpected"),
      },
      setupToken: null,
      signInLinkToken: null,
      authorizeApp: failing("unexpected"),
      offer: null,
    }),
  );
};

const button = (name: string) => screen.findByRole("button", { name });
const press = async (name: string) => fireEvent.click(await button(name));
// The panel is after the list in the document, so its field is the last one with the label.
const field = async (label: string) =>
  (
    await screen.findAllByLabelText<HTMLInputElement>((content) =>
      content.startsWith(label),
    )
  ).at(-1)!;
const fill = async (label: string, value: string) =>
  fireEvent.change(await field(label), { target: { value } });
const recordTitle = (name: string) =>
  screen.findByRole("heading", { level: 1, name });

const openFromList = async (title: string) => {
  fireEvent.click(await screen.findByRole("link", { name: title }));
  return screen.findByRole("dialog", { name: title });
};

const goOffline = () =>
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);

// jsdom has no IntersectionObserver, which the side panel watches its edge with.
class NoIntersections {
  readonly observe = () => undefined;
  readonly unobserve = () => undefined;
  readonly disconnect = () => undefined;
}

// The first import of a lazy page can take longer than the 1 second that findBy waits.
beforeAll(() =>
  Promise.all([
    import("./Home"),
    import("./SearchResults"),
    import("./MusicWorkDetail"),
  ]),
);
beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", NoIntersections);
  return activate("zh-Hant-TW");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("shows a work's details and versions as a full page at its URL", async () => {
  await show();

  await recordTitle("Work 1");
  expect(screen.getByText("A sample hymn")).toBeDefined();
  expect(screen.getByText("1779")).toBeDefined();
  expect(screen.getByText(/First <b>paragraph/).textContent).toBe(
    hymn.background,
  );
  expect(screen.getByText("What it says.")).toBeDefined();
  expect(await screen.findByText("編號 101")).toBeDefined();
  expect(screen.getByText("編號 215")).toBeDefined();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("heading", { name: "作品" })).toBeNull();

  await press("返回");
  await recordTitle("首頁");
  expect(window.location.pathname).toBe("/");
});

test("opens a work of the list in a side panel at its URL, and closes back to the list", async () => {
  await show({}, "/search");
  const panel = await openFromList("Work 1");

  expect(window.location.pathname).toBe("/works/w1");
  expect(await within(panel).findByText("1779")).toBeDefined();
  expect(
    screen.getByRole("heading", { level: 1, name: "搜尋", hidden: true }),
  ).toBeDefined();
  expect(panel.contains(document.activeElement)).toBe(true);

  await press("關閉");
  await waitFor(() => expect(window.location.pathname).toBe("/search"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("keeps the list as it was while the side panel opens and closes", async () => {
  await show({}, "/search");
  const list = await recordTitle("搜尋");

  await openFromList("Work 1");
  await press("關閉");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  expect(list.isConnected).toBe(true);
});

test("says that a work has no background, interpretation or versions", async () => {
  await show({
    get: () =>
      ok({
        ...hymn,
        subtitle: null,
        year: null,
        background: null,
        interpretation: null,
      }),
    scoreFiles: { ...readable.scoreFiles, versions: () => ok([]) },
  });

  expect(await screen.findByText("還沒有背景說明。")).toBeDefined();
  expect(screen.getByText("還沒有詮釋說明。")).toBeDefined();
  expect(await screen.findByText("還沒有版本。")).toBeDefined();
  expect(screen.queryByText("年份")).toBeNull();
});

test("shows the loading states of the work and its versions", async () => {
  await show({ get: never });
  expect(await screen.findByText("正在載入作品…")).toBeDefined();
  cleanup();

  await show({ scoreFiles: { ...readable.scoreFiles, versions: never } });
  expect(await screen.findByText("正在載入版本…")).toBeDefined();
});

test("says that the work does not exist", async () => {
  await show({ get: failing("notFound") });

  expect((await screen.findByRole("alert")).textContent).toBe(
    "找不到這件作品。",
  );
  expect(screen.queryByRole("button", { name: "再試一次" })).toBeNull();
});

test("says why a work could not load, and tries again", async () => {
  const answers = [failing("unexpected"), () => ok(hymn)];
  await show({ get: () => answers.shift()!() });

  expect((await screen.findByRole("alert")).textContent).toContain(
    "伺服器發生錯誤",
  );
  await press("再試一次");
  await recordTitle("Work 1");
});

test("says why the versions could not load, and tries again", async () => {
  const answers = [failing("unexpected"), () => ok(versions)];
  await show({
    scoreFiles: {
      ...readable.scoreFiles,
      versions: () => answers.shift()!(),
    },
  });

  await recordTitle("Work 1");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "伺服器發生錯誤",
  );
  await press("再試一次");
  expect(await screen.findByText("編號 101")).toBeDefined();
});

test.each<Role>(["contributor", "viewer"])(
  "offers a %s no way to create or change a work",
  async (role) => {
    await show({ role: () => ok(role) }, "/search");
    await openFromList("Work 1");
    await screen.findByText("1779");

    expect(screen.queryByRole("button", { name: "編輯" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "新增", hidden: true }),
    ).toBeNull();
  },
);

test("saves the five fields and shows the new values", async () => {
  const updates: unknown[] = [];
  await show({
    update: (target, change) => {
      updates.push([target.revision, change]);
      return ok({ ...hymn, ...change, revision: 2 });
    },
  });

  await press("編輯");
  await fill("標題", "Grace");
  await fill("副標題", " ");
  await fill("年份", "");
  await fill("背景說明", "New background");
  await fill("詮釋說明", "New interpretation");
  await press("儲存");

  const title = await recordTitle("Grace");
  expect(updates).toEqual([
    [
      1,
      {
        title: "Grace",
        subtitle: null,
        year: null,
        background: "New background",
        interpretation: "New interpretation",
      },
    ],
  ]);
  expect(screen.queryByText("A sample hymn")).toBeNull();
  expect(screen.queryByText("年份")).toBeNull();
  expect(screen.getByText("New background")).toBeDefined();
  expect(document.activeElement).toBe(title);
});

test("shows an error beside each invalid field, focuses the first and clears it on a change", async () => {
  const update = vi.fn(failing("unexpected"));
  await show({ update });

  await press("編輯");
  await fill("副標題", "x".repeat(201));
  await fill("年份", "17th century");
  await fill("背景說明", "x".repeat(10_001));
  await fill("詮釋說明", "x".repeat(10_001));
  await press("儲存");

  expect(
    await screen.findByText("請輸入最多 200 個字元的副標題。"),
  ).toBeDefined();
  expect(screen.getByText("請輸入 1 到 9999 的整數。")).toBeDefined();
  expect(screen.getAllByText("請輸入最多 10,000 個字元。")).toHaveLength(2);
  expect(document.activeElement).toBe(await field("副標題"));
  expect(update).not.toHaveBeenCalled();

  await fill("副標題", "Short");
  expect(screen.queryByText("請輸入最多 200 個字元的副標題。")).toBeNull();
  expect(screen.getByText("請輸入 1 到 9999 的整數。")).toBeDefined();

  await fill("標題", " ");
  await press("儲存");
  expect(
    await screen.findByText("請輸入 1 到 200 個字元的標題。"),
  ).toBeDefined();
  expect(document.activeElement).toBe(await field("標題"));
});

test.each<[AppErrorKind, string]>([
  ["forbidden", "你的權限角色不能做這件事。"],
  ["unavailable", "無法連上 selah。請檢查網路連線後再試一次。"],
])("keeps the changes and says why a %s change failed", async (kind, why) => {
  await show({ update: failing(kind) });

  await press("編輯");
  await fill("標題", "Grace");
  await press("儲存");

  expect((await screen.findByRole("alert")).textContent).toBe(why);
  expect((await field("標題")).value).toBe("Grace");
});

test("asks the member to reload a work that someone else changed first", async () => {
  const theirs = { ...hymn, title: "Theirs", revision: 2 };
  const reads = [hymn, theirs];
  await show({ get: () => ok(reads.shift()!), update: failing("conflict") });

  await press("編輯");
  await fill("標題", "Mine");
  await press("儲存");

  expect((await screen.findByRole("alert")).textContent).toContain(
    "這件作品已被修改，你的修改沒有儲存。",
  );
  expect((await field("標題")).value).toBe("Mine");
  expect((await button("儲存")).hasAttribute("disabled")).toBe(true);

  await press("重新載入");
  await recordTitle("Theirs");
});

test("says why the latest content did not load after a conflict, and tries again", async () => {
  const theirs = { ...hymn, title: "Theirs", revision: 2 };
  const reads = [() => ok(hymn), failing("unexpected"), () => ok(theirs)];
  await show({ get: () => reads.shift()!(), update: failing("conflict") });

  await press("編輯");
  await fill("標題", "Mine");
  await press("儲存");
  await press("重新載入");

  expect((await screen.findByRole("alert")).textContent).toContain(
    "伺服器發生錯誤",
  );
  await press("再試一次");
  await recordTitle("Theirs");
  expect(screen.queryByRole("alert")).toBeNull();
});

const savingLater = () => {
  const { promise, resolve } =
    Promise.withResolvers<Awaited<ReturnType<LibraryActions["update"]>>>();
  return { update: () => promise, resolve };
};

test("locks the edit while it saves", async () => {
  const { update, resolve } = savingLater();
  await show({ update }, "/search");
  await openFromList("Work 1");
  await press("編輯");
  await fill("標題", "Grace");
  await press("儲存");

  expect(screen.getByText("正在儲存…")).toBeDefined();
  expect((await field("背景說明")).readOnly).toBe(true);
  for (const name of ["取消", "儲存", "關閉"])
    expect((await button(name)).hasAttribute("disabled")).toBe(true);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  expect(screen.queryByRole("alertdialog")).toBeNull();

  resolve({ ok: true, value: { ...hymn, title: "Grace", revision: 2 } });
  await recordTitle("Grace");
});

test("keeps the focus in the side panel each time a save fails (#110)", async () => {
  await show({ update: failing("unavailable") }, "/search");
  await openFromList("Work 1");
  await press("編輯");
  await fill("標題", "Grace");

  for (const attempt of ["first", "second"]) {
    (await button("儲存")).focus();
    await press("儲存");
    await waitFor(() =>
      expect(document.activeElement, `${attempt} save`).toBe(
        screen.getByRole("alert").parentElement,
      ),
    );
    await waitFor(async () =>
      expect((await button("儲存")).hasAttribute("disabled")).toBe(false),
    );
  }

  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await screen.findByRole("alertdialog", { name: "放棄修改？" });
});

test("shows the saved values when a read from before the save answers later (#110)", async () => {
  const { promise, resolve } =
    Promise.withResolvers<Awaited<ReturnType<LibraryActions["get"]>>>();
  const get = vi
    .fn<LibraryActions["get"]>(() => promise)
    .mockImplementationOnce(() => ok(hymn));
  await show({
    get,
    update: (_target, change) => ok({ ...hymn, ...change, revision: 2 }),
  });
  await press("編輯");
  await fill("標題", "Grace");
  const network = goOffline();
  fireEvent(window, new Event("offline"));
  network.mockReturnValue(true);
  fireEvent(window, new Event("online"));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));

  await press("儲存");
  await recordTitle("Grace");
  await act(async () => {
    resolve({ ok: true, value: hymn });
    await new Promise((done) => setTimeout(done));
  });

  expect(await recordTitle("Grace")).toBeDefined();
});

test("leaves the page once the changes are saved", async () => {
  const { update, resolve } = savingLater();
  await show({ update });
  await press("編輯");
  await fill("標題", "Grace");
  await press("儲存");

  await press("返回");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(window.location.pathname).toBe("/works/w1");

  resolve({ ok: true, value: { ...hymn, title: "Grace", revision: 2 } });
  await recordTitle("首頁");
});

test("asks before it leaves the page when the save failed", async () => {
  const { update, resolve } = savingLater();
  await show({ update });
  await press("編輯");
  await fill("標題", "Grace");
  await press("儲存");
  await press("返回");

  resolve({ ok: false, error: { kind: "unavailable" } });

  await screen.findByRole("alertdialog", { name: "放棄修改？" });
  expect(window.location.pathname).toBe("/works/w1");
});

test("sends only the changed field, and offers the edit on a server without roles", async () => {
  const update = vi.fn<LibraryActions["update"]>((_target, change) =>
    ok({ ...hymn, ...change, revision: 2 }),
  );
  await show({ role: failing("notFound"), update });

  await press("編輯");
  await fill("標題", "Grace");
  await press("儲存");

  await recordTitle("Grace");
  expect(update.mock.calls[0]?.[1]).toEqual({ title: "Grace" });
});

test("opens a work saved on the device from its list", async () => {
  await show(
    {
      list: failing("unavailable"),
      offline: {
        ...readable.offline,
        works: () => ok([{ work: summary, versions }]),
      },
    },
    "/",
  );

  const panel = await openFromList("Work 1");
  expect(await within(panel).findByText("1779")).toBeDefined();
});

test("saves over the change of someone else once the member reloaded it (#15)", async () => {
  const theirs = { ...hymn, title: "Theirs", revision: 2 };
  const reads = [hymn];
  const revisions: number[] = [];
  await show({
    get: () => ok(reads.shift() ?? theirs),
    update: ({ revision }, change) => {
      revisions.push(revision);
      return revision === theirs.revision
        ? ok({ ...theirs, ...change, revision: 3 })
        : failing("conflict")();
    },
  });

  await press("編輯");
  await fill("標題", "Mine");
  await press("儲存");
  await press("重新載入");
  expect(await recordTitle("Theirs")).toBeDefined();

  await press("編輯");
  await fill("標題", "Mine");
  await press("儲存");
  expect(await recordTitle("Mine")).toBeDefined();
  expect(revisions).toEqual([1, 2]);
});

test.each<[string, LibraryActions["update"]]>([
  ["saved", (_target, change) => ok({ ...hymn, ...change, revision: 2 })],
  ["reloaded", failing("conflict")],
])("reloads the list under the panel after a work is %s", async (_, update) => {
  const list = vi.fn(readable.list);
  await show({ list, update }, "/search");
  await openFromList("Work 1");
  expect(list).toHaveBeenCalledTimes(1);

  await press("編輯");
  await fill("標題", "Grace");
  await press("儲存");
  await waitFor(() => {
    const reload = screen.queryByRole("button", { name: "重新載入" });
    if (reload) fireEvent.click(reload);
    expect(list).toHaveBeenCalledTimes(2);
  });
});

test("closes the edit form without a question when nothing changed", async () => {
  await show();

  await press("編輯");
  await press("取消");

  expect(await button("編輯")).toBeDefined();
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

test("leaves the edit form without a request when the member saves no change", async () => {
  const update = vi.fn(failing("unexpected"));
  await show({ update });

  await press("編輯");
  await press("儲存");

  expect(await button("編輯")).toBeDefined();
  expect(update).not.toHaveBeenCalled();
});

test("asks before the member leaves the page with unsaved changes", async () => {
  await show();
  await press("編輯");
  await fill("標題", "Grace");

  await press("返回");
  await screen.findByRole("alertdialog", { name: "放棄修改？" });
  await press("繼續編輯");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(window.location.pathname).toBe("/works/w1");
  expect((await field("標題")).value).toBe("Grace");

  await press("返回");
  await press("放棄");
  await recordTitle("首頁");
  expect(window.location.pathname).toBe("/");
});

test("asks once before closing the panel discards the changes", async () => {
  await show({}, "/search");
  await openFromList("Work 1");
  await press("編輯");
  await fill("標題", "Grace");

  await press("關閉");
  await press("放棄");

  await waitFor(() => expect(window.location.pathname).toBe("/search"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

test("shows a saved work offline without its prose, and turns editing off", async () => {
  goOffline();
  await show({
    get: failing("unavailable"),
    offline: {
      ...readable.offline,
      works: () => ok([{ work: summary, versions }]),
    },
  });

  await recordTitle("Work 1");
  expect(screen.getByText("背景說明需要連線。")).toBeDefined();
  expect(screen.getByText("詮釋說明需要連線。")).toBeDefined();
  expect(screen.getByText("編號 101")).toBeDefined();
  expect(
    screen.getByText("目前離線。連線後才能修改作品與版本。"),
  ).toBeDefined();
  expect((await button("編輯")).hasAttribute("disabled")).toBe(true);
});

test.each<[string, () => Promise<unknown>]>([
  ["the member tries again", () => press("再試一次")],
  [
    "the device is online again",
    async () => {
      fireEvent(window, new Event("offline"));
      fireEvent(window, new Event("online"));
    },
  ],
])("reads the work from the server when %s", async (_, reconnect) => {
  const answers = [failing("unavailable")];
  await show({
    get: () => (answers.shift() ?? (() => ok(hymn)))(),
    offline: {
      ...readable.offline,
      works: () => ok([{ work: summary, versions }]),
    },
  });
  await screen.findByText("背景說明需要連線。");

  await reconnect();

  expect(await screen.findByText("What it says.")).toBeDefined();
  expect((await button("編輯")).hasAttribute("disabled")).toBe(false);
});

test("reads the role again too when the member tries again", async () => {
  let reachable = false;
  const once =
    <T,>(answer: () => Promise<T>) =>
    () =>
      reachable ? answer() : failing("unavailable")();
  await show({
    get: once(() => ok(hymn)),
    role: once(() => ok("editor" as const)),
  });
  await screen.findByRole("alert");

  reachable = true;
  await press("再試一次");

  expect((await button("編輯")).hasAttribute("disabled")).toBe(false);
});

test("reads the work and the role when a client that opened offline is online again", async () => {
  const network = goOffline();
  const online =
    <T,>(answer: () => Promise<T>) =>
    () =>
      window.navigator.onLine ? answer() : failing("unavailable")();
  await show({
    get: online(() => ok(hymn)),
    role: online(() => ok("editor" as const)),
    offline: {
      ...readable.offline,
      works: () => ok([{ work: summary, versions }]),
    },
  });
  await screen.findByText("背景說明需要連線。");

  network.mockReturnValue(true);
  fireEvent(window, new Event("online"));

  expect(await screen.findByText("What it says.")).toBeDefined();
  expect((await button("編輯")).hasAttribute("disabled")).toBe(false);
});

test("reads the work again when a request sent offline fails after the device is online again (#121)", async () => {
  const network = goOffline();
  const sentOffline =
    Promise.withResolvers<Awaited<ReturnType<ReturnType<typeof failing>>>>();
  const answers = [() => sentOffline.promise];
  await show({
    get: () => (answers.shift() ?? (() => ok(hymn)))(),
  });
  await screen.findByText("正在載入作品…");

  network.mockReturnValue(true);
  fireEvent(window, new Event("online"));
  sentOffline.resolve(await failing("unavailable")());

  expect(await screen.findByText("What it says.")).toBeDefined();
});

test("says that selah cannot be reached when the device has no copy of the work", async () => {
  await show({ get: failing("unavailable") });

  expect((await screen.findByRole("alert")).textContent).toContain(
    "無法連上 selah。",
  );
});

test("says why the device cannot read the saved work", async () => {
  await show({
    get: failing("unavailable"),
    offline: { ...readable.offline, works: failing("storageFailed") },
  });

  expect((await screen.findByRole("alert")).textContent).toContain(
    "這台裝置無法儲存 selah 的離線資料。",
  );
});

const asAdministrator = { role: () => ok<Role>("administrator") };
const confirmDeletion = async () => {
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "刪除" }));
};

test("adds a version without a number and shows the versions again", async () => {
  const added: unknown[] = [];
  const reads = [
    versions,
    [...versions, { ...versions[0]!, id: "v3", catalogNumber: 216 }],
  ];
  await show({
    scoreFiles: { ...readable.scoreFiles, versions: () => ok(reads.shift()!) },
    version: {
      ...readable.version,
      create: (musicWorkId, version) => {
        added.push([musicWorkId, version.catalogNumber, version.bpm]);
        return ok({
          work: hymn,
          version: {
            ...undescribedVersion,
            id: "v3",
            catalogNumber: 216,
            lyrics: [],
            copyright: null,
            revision: 1,
            scoreFiles: [],
          },
        });
      },
    },
  });

  await press("新增版本");
  await fill("BPM", "72");
  await press("新增版本");

  expect(await screen.findByRole("link", { name: "編號 216" })).toBeDefined();
  expect(added).toEqual([["w1", null, 72]]);
});

test("says beside the number that another version has it", async () => {
  await show({
    version: {
      ...readable.version,
      create: failing("catalogNumberTaken"),
    },
  });

  await press("新增版本");
  await fill("編號", "101");
  await press("新增版本");

  await waitFor(async () =>
    expect((await field("編號")).getAttribute("aria-invalid")).toBe("true"),
  );
  expect((await field("編號")).value).toBe("101");
});

test("deletes the work after a confirmation and returns to the list", async () => {
  const removed: string[] = [];
  const lists = [[summary], []];
  await show(
    {
      ...asAdministrator,
      list: () => ok({ items: lists.shift() ?? [], nextCursor: null }),
      remove: (id) => {
        removed.push(id);
        return ok(null);
      },
    },
    "/search",
  );
  await openFromList("Work 1");

  await press("刪除");
  const dialog = await screen.findByRole("alertdialog", {
    name: "刪除「Work 1」？",
  });
  expect(dialog.textContent).toContain("2 個版本");
  expect(removed).toEqual([]);
  await confirmDeletion();

  expect(await screen.findByText("還沒有作品。")).toBeDefined();
  expect(removed).toEqual(["w1"]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("keeps the work and says why when the deletion fails", async () => {
  await show({ ...asAdministrator, remove: failing("unavailable") });

  await press("刪除");
  await confirmDeletion();

  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  expect(await recordTitle("Work 1")).toBeDefined();
});

test("offers an editor to add a version, but not to delete the work", async () => {
  await show();

  expect(await button("新增版本")).toBeDefined();
  expect(screen.queryByRole("button", { name: "刪除" })).toBeNull();
});

test.each<Role>(["contributor", "viewer"])(
  "offers a %s neither a new version nor the deletion",
  async (role) => {
    await show({ role: () => ok(role) });
    await screen.findByRole("link", { name: "編號 101" });

    expect(screen.queryByRole("button", { name: "新增版本" })).toBeNull();
    expect(screen.queryByRole("button", { name: "刪除" })).toBeNull();
  },
);
