import type { AppErrorKind } from "@selah/core/application/result";
import type { MusicWork } from "@selah/core/domain/library";
import type { SearchPage } from "@selah/core/application/search";
import type { Role } from "@selah/core/domain/role";
import { activate } from "@selah/i18n";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { webApp } from "./App";
import type { LibraryActions } from "./MusicWorkList";
import { refusedPasskeys } from "./testPasskeys";
import { refusedMembership } from "./testMembership";
import { noLinks } from "./testLinks";
import { noPeople } from "./testPeople";
import { refusedTotp } from "./testTotp";
import { noReauthentication } from "./testReauthentication";
import { noRecentVersions } from "./testRecentVersions";

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });
const never = () => new Promise<never>(() => {});

const hymn: MusicWork = {
  id: "w1",
  title: "Work 1",
  versionCount: 1,
  revision: 1,
  subtitle: "A sample hymn",
  year: null,
  background: null,
  interpretation: null,
};

const found = (items: SearchPage["items"]) =>
  ok<SearchPage>({ items, themes: [], people: [], nextCursor: null });

const library: LibraryActions = {
  list: () => ok({ items: [], nextCursor: null }),
  get: () => ok(hymn),
  search: () => found([]),
  suggest: failing("unexpected"),
  searchFilters: failing("unexpected"),
  create: () => ok(hymn),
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
    versions: () => ok([]),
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
  actions: Partial<LibraryActions> = {},
  path = "/works/new",
) => {
  window.history.replaceState(null, "", path);
  const done = () => ok(null);
  render(
    await webApp({
      library: { ...library, ...actions },
      totp: refusedTotp,
      passkeys: refusedPasskeys,
      membership: refusedMembership,
      reauthentication: noReauthentication,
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

const press = async (name: string) => {
  const button = await screen.findByRole<HTMLButtonElement>("button", { name });
  await waitFor(() => expect(button.disabled).toBe(false));
  fireEvent.click(button);
};
const field = (label: string) =>
  screen.findByLabelText<HTMLInputElement>((content) =>
    content.startsWith(label),
  );
const fill = async (label: string, value: string) =>
  fireEvent.change(await field(label), { target: { value } });
const title = (name: string) =>
  screen.findByRole("heading", { level: 1, name });

// The first import of a lazy page can take longer than the 1 second that findBy waits.
beforeAll(() =>
  Promise.all([
    import("./NewMusicWork"),
    import("./Home"),
    import("./SearchResults"),
    import("./MusicWorkDetail"),
    import("./NotFound"),
  ]),
);
beforeEach(() => activate("zh-Hant-TW"));
afterEach(cleanup);

test("creates a work with its first version and opens it", async () => {
  const created: unknown[] = [];
  await show({
    create: (work) => {
      created.push([work.title, work.version.catalogNumber, work.version.bpm]);
      return ok(hymn);
    },
  });

  await fill("標題", "Work 1");
  await fill("BPM", "72");
  await press("建立作品");

  expect(await title("Work 1")).toBeDefined();
  expect(window.location.pathname).toBe("/works/w1");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(created).toEqual([["Work 1", null, 72]]);
});

test("keeps what the editor typed and sends the same key after a failed create", async () => {
  const keys: string[] = [];
  const answers = [failing("unavailable"), () => ok(hymn)];
  await show({
    create: (_work, key) => {
      keys.push(key);
      return answers.shift()!();
    },
  });

  await fill("標題", "Work 1");
  await press("建立作品");
  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  expect((await field("標題")).value).toBe("Work 1");
  await press("建立作品");

  await title("Work 1");
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
});

test("sends another key once the fields changed", async () => {
  const keys: string[] = [];
  await show({
    create: (_work, key) => {
      keys.push(key);
      return failing("unavailable")();
    },
  });

  await fill("標題", "Work 1");
  await press("建立作品");
  await screen.findByRole("alert");
  await fill("標題", "Work 2");
  await press("建立作品");

  await waitFor(() => expect(new Set(keys).size).toBe(2));
});

test("lists the works with the same title before the save", async () => {
  await show({
    search: () =>
      found(
        [hymn, { ...hymn, id: "w2", title: "Work 10" }].map((work) => ({
          work,
          versions: [],
        })),
      ),
  });

  await fill("標題", "work 1");

  const same = await screen.findByRole("region", { name: "標題相同的作品" });
  expect(same.textContent).toContain("Work 1");
  expect(same.textContent).not.toContain("Work 10");
});

test.each<[string, LibraryActions["search"], string]>([
  ["looks for", never, "正在尋找標題相同的作品…"],
  ["cannot look for", failing("unexpected"), "selah 無法檢查標題相同的作品。"],
  ["finds no", () => found([]), "沒有標題相同的作品。"],
])("says that it %s works with the same title", async (_, search, message) => {
  await show({ search });

  await fill("標題", "Work 1");

  expect(await screen.findByText(message)).toBeDefined();
});

test("asks before the editor leaves the fields that are not saved", async () => {
  await show();

  await fill("標題", "Work 1");
  await press("取消");
  await screen.findByRole("alertdialog");
  await press("放棄");

  expect(await title("首頁")).toBeDefined();
});

test.each<Role>(["contributor", "viewer"])(
  "offers a %s no new work",
  async (role) => {
    await show({ role: () => ok(role) });
    expect(await title("找不到頁面")).toBeDefined();
    cleanup();

    await show({ role: () => ok(role) }, "/search");
    await screen.findByText("還沒有作品。");
    expect(screen.queryByRole("link", { name: "新增作品" })).toBeNull();
  },
);

test("opens the page of a new work from the list", async () => {
  await show({}, "/search");

  fireEvent.click(await screen.findByRole("link", { name: "新增作品" }));

  expect(await title("新增作品")).toBeDefined();
  expect(screen.queryByRole("link", { name: "教會成員" })).toBeNull();
});
