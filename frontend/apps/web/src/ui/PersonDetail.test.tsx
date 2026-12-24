import type { PersonGateway } from "@selah/core/application/person";
import type { AppErrorKind } from "@selah/core/application/result";
import type { Person, PersonCredit } from "@selah/core/domain/person";
import type { Role } from "@selah/core/domain/role";
import { activate } from "@selah/i18n";
import {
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
import { noLinks } from "./testLinks";
import { refusedPasskeys } from "./testPasskeys";
import { noReauthentication } from "./testReauthentication";
import { refusedMembership } from "./testMembership";
import { noPeople } from "./testPeople";
import { refusedTotp } from "./testTotp";
import { noRecentVersions } from "./testRecentVersions";

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });
const never = () => new Promise<never>(() => {});

const john: Person = { id: "p1", name: "John Newton", revision: 1 };
const work = { id: "w1", title: "Work 1" };
const lyrics: PersonCredit = { role: "lyricist", work, version: null };
const translation: PersonCredit = {
  role: "translator",
  work: { id: "w2", title: "Work 2" },
  version: {
    id: "v1",
    catalogNumber: 101,
    kind: "translation",
    language: "nan",
  },
};
const readable: PersonGateway = {
  ...noPeople,
  get: () => ok(john),
  creditsOf: () => ok({ items: [lyrics, translation], nextCursor: null }),
};

const show = async (
  people: Partial<PersonGateway> = {},
  library: Partial<LibraryActions> = {},
) => {
  window.history.replaceState(null, "", "/people/p1");
  const done = () => ok(null);
  const refused = failing("unexpected");
  render(
    await webApp({
      library: {
        list: () => ok({ items: [], nextCursor: null }),
        get: refused,
        search: refused,
        suggest: refused,
        searchFilters: refused,
        create: refused,
        update: refused,
        remove: refused,
        version: {
          get: refused,
          create: refused,
          update: refused,
          remove: refused,
        },
        recentVersions: noRecentVersions,
        links: noLinks,
        people: { ...readable, ...people },
        role: () => ok<Role>("editor"),
        scoreFiles: {
          versions: refused,
          upload: refused,
          read: refused,
          download: refused,
        },
        offline: {
          save: refused,
          works: () => ok([]),
          versions: refused,
        },
        ...library,
      },
      totp: refusedTotp,
      passkeys: refusedPasskeys,
      reauthentication: noReauthentication,
      membership: refusedMembership,
      identity: {
        setPassword: done,
        signIn: refused,
        finishSignIn: refused,
        signOut: done,
        listSignInProviders: () => ok([]),
        signInMethods: () => ok({ signInLink: false, passkey: false }),
        requestSignInLink: done,
        signInWithLink: refused,
        signInWithPasskey: refused,
      },
      setupToken: null,
      signInLinkToken: null,
      authorizeApp: refused,
      offer: null,
    }),
  );
};

const name = (text: string) =>
  screen.findByRole("heading", { level: 1, name: text });
const press = async (label: string) =>
  fireEvent.click(await screen.findByRole("button", { name: label }));
const rename = async (typed: string) => {
  await press("編輯");
  fireEvent.change(await screen.findByRole("textbox", { name: /^名稱/u }), {
    target: { value: typed },
  });
  await press("儲存");
};

// The first import of a lazy page can take longer than the 1 second that findBy waits.
beforeAll(() => import("./PersonDetail"));
beforeEach(() => activate("zh-Hant-TW"));
afterEach(cleanup);

test("shows the works and the versions that credit the person, by role", async () => {
  await show();

  await name("John Newton");
  const lyricist = await screen.findByRole("region", { name: "作詞" });
  expect(
    within(lyricist).getByRole("link", { name: "Work 1" }).getAttribute("href"),
  ).toBe("/works/w1");
  const translator = screen.getByRole("region", { name: "翻譯" });
  expect(
    within(translator)
      .getByRole("link", { name: "Work 2" })
      .getAttribute("href"),
  ).toBe("/versions/v1");
  expect(
    within(translator).getByText("編號 101 · 翻譯版本 · 閩南語"),
  ).toBeDefined();
  expect(screen.queryByRole("region", { name: "作曲" })).toBeNull();
});

test("adds the next page to the roles", async () => {
  const second = { ...lyrics, work: { id: "w3", title: "Work 3" } };
  const creditsOf = vi.fn<PersonGateway["creditsOf"]>((_id, cursor) =>
    cursor === null
      ? ok({ items: [lyrics], nextCursor: "c2" })
      : ok({ items: [second], nextCursor: null }),
  );
  await show({ creditsOf });

  await press("載入更多");

  await screen.findByRole("link", { name: "Work 3" });
  const lyricist = screen.getByRole("region", { name: "作詞" });
  expect(within(lyricist).getAllByRole("link")).toHaveLength(2);
  expect(creditsOf).toHaveBeenLastCalledWith("p1", "c2");
});

test("changes the name, and shows the new one", async () => {
  const update = vi.fn<PersonGateway["update"]>((_person, change) =>
    ok({ ...john, ...change, revision: 2 }),
  );
  await show({ update });

  await rename(" J. Newton ");

  const heading = await name("J. Newton");
  await waitFor(() => expect(document.activeElement).toBe(heading));
  expect(update).toHaveBeenCalledWith(john, { name: "J. Newton" });
});

test("refuses an empty name beside the field", async () => {
  const update = vi.fn(readable.update);
  await show({ update });

  await rename("  ");

  expect(
    await screen.findByText("請輸入 1 到 200 個字元的名稱。"),
  ).toBeDefined();
  expect(update).not.toHaveBeenCalled();
});

test("reloads a person that someone else changed first", async () => {
  const get = vi
    .fn(readable.get)
    .mockReturnValueOnce(ok(john))
    .mockReturnValue(ok({ ...john, name: "Newton", revision: 2 }));
  await show({ get, update: failing("conflict") });

  await rename("J. Newton");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "這位人物已被修改",
  );
  await press("重新載入");

  await name("Newton");
});

test("shows no edit to a contributor and a viewer", async () => {
  for (const role of ["contributor", "viewer"] as const) {
    await show({}, { role: () => ok<Role>(role) });
    await screen.findByRole("link", { name: "Work 1" });
    expect(screen.queryByRole("button", { name: "編輯" })).toBeNull();
    cleanup();
  }
});

test("shows that it loads the person, and why it could not", async () => {
  await show({ get: never });
  expect(await screen.findByText("載入人物…")).toBeDefined();
  cleanup();

  await show({ get: failing("notFound") });
  expect(await screen.findByText("selah 找不到這位人物。")).toBeDefined();
  cleanup();

  const answers = [failing("unavailable"), readable.get];
  await show({ get: (id) => answers.shift()!(id) });
  await press("再試一次");
  await name("John Newton");
});

test("shows that it loads the credited works, that there are none, and why it could not", async () => {
  await show({ creditsOf: never });
  expect(await screen.findByText("載入署名的作品…")).toBeDefined();
  cleanup();

  const none = () => ok({ items: [], nextCursor: null });
  const answers = [failing("unexpected"), none];
  await show({ creditsOf: () => answers.shift()!() });
  await screen.findByRole("alert");
  await press("再試一次");
  expect(await screen.findByText("還沒有署名的作品。")).toBeDefined();
});
