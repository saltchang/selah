import type { PersonGateway } from "@selah/core/application/person";
import type { AppErrorKind } from "@selah/core/application/result";
import type { Credit, PersonSummary } from "@selah/core/domain/person";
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

const work = { id: "w1", title: "Work 1", versionCount: 1, revision: 1 };
const version = {
  ...undescribedVersion,
  id: "v1",
  catalogNumber: 101,
  scoreFiles: [],
};
const john: PersonSummary = { id: "p1", name: "John Newton" };
const johnny: PersonSummary = { id: "p2", name: "Johnny" };

/** A server with two people, which keeps the credits of one target. */
const peopleWith = (first: readonly Credit[] = []) => {
  let credits = first;
  let people: readonly PersonSummary[] = [john, johnny];
  return {
    ...noPeople,
    find: vi.fn((text: string) =>
      ok(people.filter(({ name }) => name.includes(text))),
    ),
    create: vi.fn((name: string) => {
      const person = { id: "p3", name };
      people = [...people, person];
      return ok({ ...person, revision: 1 });
    }),
    credits: vi.fn(() => ok(credits)),
    addCredit: vi.fn((_target, role, id) => {
      const person = people.find((known) => known.id === id)!;
      credits = [...credits, { role, person }];
      return ok(null);
    }),
    removeCredit: vi.fn((_target, role, id) => {
      credits = credits.filter(
        (credit) => credit.role !== role || credit.person.id !== id,
      );
      return ok(null);
    }),
  } satisfies PersonGateway;
};

const show = async (
  people: PersonGateway,
  path = "/works/w1",
  library: Partial<LibraryActions> = {},
) => {
  window.history.replaceState(null, "", path);
  const done = () => ok(null);
  const refused = failing("unexpected");
  render(
    await webApp({
      library: {
        list: () => ok({ items: [work], nextCursor: null }),
        get: () =>
          ok({
            ...work,
            subtitle: null,
            year: null,
            background: null,
            interpretation: null,
          }),
        search: refused,
        suggest: refused,
        searchFilters: refused,
        create: refused,
        update: refused,
        remove: refused,
        version: {
          get: () => ok({ work, version }),
          create: refused,
          update: refused,
          remove: refused,
        },
        recentVersions: noRecentVersions,
        links: noLinks,
        people,
        role: () => ok<Role>("editor"),
        scoreFiles: {
          versions: () => ok([]),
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

const press = async (name: string) =>
  fireEvent.click(await screen.findByRole("button", { name }));
const personField = () => screen.findByRole("combobox", { name: /^人物/u });
const typeName = async (name: string) => {
  const field = await personField();
  act(() => field.focus());
  fireEvent.input(field, { target: { value: name } });
};
const optionNames = () =>
  screen
    .getAllByRole("option")
    .map(
      ({ textContent }: Readonly<{ textContent: string | null }>) =>
        textContent,
    );
const choose = async (name: string) =>
  fireEvent.click(await screen.findByRole("option", { name }));
const creditLink = (name: string) => screen.findByRole("link", { name });

// The first import of a lazy page can take longer than the 1 second that findBy waits.
beforeAll(() =>
  Promise.all([import("./MusicWorkDetail"), import("./VersionDetail")]),
);
beforeEach(() => activate("zh-Hant-TW"));
afterEach(cleanup);

test("credits a person that selah has on a work", async () => {
  const people = peopleWith();
  await show(people);
  expect(await screen.findByText("還沒有署名。")).toBeDefined();

  await press("編輯署名");
  await typeName("John");
  await screen.findByRole("option", { name: "Johnny" });
  expect(optionNames()).toEqual(["John Newton", "Johnny", "建立「John」"]);
  await choose("John Newton");
  await press("加入");

  expect((await creditLink("John Newton")).getAttribute("href")).toBe(
    "/people/p1",
  );
  expect(screen.getByRole("term").textContent).toBe("作詞");
  expect(screen.getByText("已加入作詞：John Newton。")).toBeDefined();
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole("region", { name: "署名" }),
  );
  expect(people.create).not.toHaveBeenCalled();
  expect(people.addCredit).toHaveBeenCalledWith(
    { kind: "musicWork", id: "w1" },
    "lyricist",
    "p1",
  );
});

test("credits the person that the editor chose last among two with the same name", async () => {
  const people = {
    ...peopleWith(),
    find: () => ok([john, { id: "p9", name: john.name }]),
  };
  await show(people);

  await press("編輯署名");
  await typeName("John");
  const chooseAt = async (index: number) => {
    const options = await screen.findAllByRole("option", { name: john.name });
    fireEvent.click(options[index]!);
  };
  await chooseAt(0);
  const field = await personField();
  act(() => field.focus());
  fireEvent.keyDown(field, { key: "ArrowDown" });
  await chooseAt(1);
  await press("加入");

  await waitFor(() =>
    expect(people.addCredit).toHaveBeenCalledWith(
      { kind: "musicWork", id: "w1" },
      "lyricist",
      "p9",
    ),
  );
});

test("credits a translator on a version", async () => {
  const people = peopleWith();
  await show(people, "/versions/v1");

  await press("編輯署名");
  await typeName("Johnny");
  await choose("Johnny");
  await press("加入");

  await creditLink("Johnny");
  expect(people.addCredit).toHaveBeenCalledWith(
    { kind: "version", id: "v1" },
    "translator",
    "p2",
  );
});

test("does not offer to create a person whose whole name selah has", async () => {
  await show(peopleWith());

  await press("編輯署名");
  await typeName("John Newton");

  await screen.findByRole("option", { name: "John Newton" });
  expect(optionNames()).toEqual(["John Newton"]);
});

test("creates a person that selah does not have, and credits the person", async () => {
  const people = peopleWith();
  await show(people);

  await press("編輯署名");
  await typeName("New author");
  await choose("建立「New author」");
  await press("加入");

  await creditLink("New author");
  expect(people.create).toHaveBeenCalledTimes(1);
});

test("tries again with the same key after the credit of a new person failed", async () => {
  const people = {
    ...peopleWith(),
    addCredit: failing("unavailable"),
  };
  await show(people);
  await press("編輯署名");
  await typeName("New author");
  await choose("建立「New author」");

  await press("加入");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "無法連上 selah。",
  );
  await press("加入");

  await waitFor(() => expect(people.create).toHaveBeenCalledTimes(2));
  const [first, second] = people.create.mock.calls;
  expect(first).toEqual(second);
});

test("asks the editor to choose a person before it adds the credit", async () => {
  const people = peopleWith();
  await show(people);

  await press("編輯署名");
  await typeName("John");
  fireEvent.keyDown(await personField(), { key: "Escape" });
  await press("加入");

  expect(
    await screen.findByText("請輸入名稱，再從清單選擇人物。"),
  ).toBeDefined();
  expect(people.addCredit).not.toHaveBeenCalled();
});

test("removes a credit, and keeps the focus in the section", async () => {
  const people = peopleWith([{ role: "composer", person: john }]);
  await show(people);

  await press("編輯署名");
  await press("移除作曲：John Newton");

  expect(await screen.findByText("還沒有署名。")).toBeDefined();
  expect(document.activeElement).toBe(
    screen.getByRole("region", { name: "署名" }),
  );
  expect(screen.getByText("已移除作曲：John Newton。")).toBeDefined();
});

test("shows the credits without their editing to a contributor and a viewer", async () => {
  for (const role of ["contributor", "viewer"] as const) {
    await show(peopleWith([{ role: "lyricist", person: john }]), "/works/w1", {
      role: () => ok<Role>(role),
    });
    await creditLink("John Newton");
    expect(screen.queryByRole("button", { name: "編輯署名" })).toBeNull();
    cleanup();
  }
});

test("shows that it loads the credits, and why it could not", async () => {
  await show({ ...noPeople, credits: never });
  expect(await screen.findByText("載入署名…")).toBeDefined();
  cleanup();

  const answers = [failing("unexpected"), () => ok([])];
  await show({ ...noPeople, credits: () => answers.shift()!() });
  await screen.findByRole("alert");
  await press("再試一次");
  expect(await screen.findByText("還沒有署名。")).toBeDefined();
});

test("shows no credits from a server that has none", async () => {
  await show(noPeople);

  await screen.findByText("還沒有背景說明。");
  await waitFor(() => expect(screen.queryByText("載入署名…")).toBeNull());
  expect(screen.queryByText("署名")).toBeNull();
});

test("turns the changes of the credits off while the device is offline", async () => {
  await show(peopleWith([{ role: "lyricist", person: john }]));
  await press("編輯署名");
  await typeName("John");
  await screen.findByRole("option", { name: "John Newton" });
  const isDisabled = (name: string) =>
    screen.getByRole<HTMLButtonElement>("button", { name }).disabled;
  const network = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  act(() => void dispatchEvent(new Event("offline")));

  expect(isDisabled("加入")).toBe(true);
  expect(isDisabled("移除作詞：John Newton")).toBe(true);
  expect(screen.queryByRole("option")).toBeNull();
  const field = await personField();
  expect(field.hasAttribute("disabled")).toBe(true);
  expect(field.getAttribute("aria-invalid")).toBeNull();
  await press("完成");
  expect(isDisabled("編輯署名")).toBe(true);

  network.mockRestore();
  act(() => void dispatchEvent(new Event("online")));
  expect(isDisabled("編輯署名")).toBe(false);
});

test("says that the credits of a saved work need a connection", async () => {
  await show(peopleWith(), "/works/w1", {
    get: failing("unavailable"),
    offline: {
      save: failing("unexpected"),
      works: () => ok([{ work, versions: [] }]),
      versions: failing("unexpected"),
    },
  });

  expect(await screen.findByText("署名需要連線。")).toBeDefined();
});
