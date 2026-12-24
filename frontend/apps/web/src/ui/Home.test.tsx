import type { AppErrorKind } from "@selah/core/application/result";
import type { RecentVersion } from "@selah/core/domain/recentVersion";
import type { Role } from "@selah/core/domain/role";
import { undescribedVersion } from "@selah/core/domain/undescribedVersion";
import type { Version } from "@selah/core/domain/version";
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
import { refusedMembership } from "./testMembership";
import { refusedPasskeys } from "./testPasskeys";
import { noPeople } from "./testPeople";
import { noReauthentication } from "./testReauthentication";
import { noRecentVersions } from "./testRecentVersions";
import { refusedTotp } from "./testTotp";

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });

const work = { id: "w1", title: "Work 1", versionCount: 2, revision: 1 };
const version: Version = {
  ...undescribedVersion,
  id: "v1",
  catalogNumber: 101,
  kind: "translation",
  key: "Eb",
  scoreFiles: [],
};
const recentOf = (number: number): RecentVersion => ({
  work: { id: `w${number}`, title: `Work ${number}` },
  version: { ...version, id: `v${number}`, catalogNumber: 100 + number },
});
const opened = [recentOf(1), recentOf(2)];

const readable: LibraryActions = {
  list: () => ok({ items: [work], nextCursor: null }),
  get: () =>
    ok({
      ...work,
      subtitle: null,
      year: null,
      background: null,
      interpretation: null,
    }),
  search: failing("unexpected"),
  suggest: failing("unexpected"),
  searchFilters: failing("unexpected"),
  create: failing("unexpected"),
  update: failing("unexpected"),
  remove: failing("unexpected"),
  version: {
    get: () => ok({ work, version }),
    create: failing("unexpected"),
    update: failing("unexpected"),
    remove: failing("unexpected"),
  },
  recentVersions: noRecentVersions,
  links: noLinks,
  people: noPeople,
  role: () => ok<Role>("viewer"),
  scoreFiles: {
    versions: () => ok([version]),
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

const show = async (library: Partial<LibraryActions> = {}, path = "/") => {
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

const listing = (
  list: LibraryActions["recentVersions"]["list"],
): Partial<LibraryActions> => ({
  recentVersions: { ...noRecentVersions, list },
});

const recentList = () =>
  screen.findByRole("region", { name: "最近開過的版本" });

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
    import("./VersionDetail"),
    import("./VersionScore"),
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

test("lists the versions that the member opened in the order of the server", async () => {
  await show(listing(() => ok({ versions: opened, isCopy: false })));

  const list = await recentList();
  await within(list).findByText("Work 1");
  expect(
    within(list)
      .getAllByRole("link")
      .map((link: Readonly<Pick<Element, "textContent">>) => link.textContent),
  ).toEqual(["Work 1", "Work 2"]);
  expect(within(list).getByText(/編號 101/)).toBeDefined();
  expect(within(list).queryByText("需要連線")).toBeNull();
});

test("opens the details of a version that the member picks", async () => {
  await show(listing(() => ok({ versions: opened, isCopy: false })));

  fireEvent.click(await screen.findByRole("link", { name: "Work 1" }));

  await screen.findByRole("dialog");
  expect(window.location.pathname).toBe("/versions/v1");
});

test("searches from the home page", async () => {
  await show({
    search: () => ok({ items: [], nextCursor: null, total: 0 }) as never,
  });

  const field = await screen.findByRole("searchbox");
  fireEvent.change(field, { target: { value: "grace" } });
  fireEvent.submit(field.closest("form")!);

  await waitFor(() => expect(window.location.pathname).toBe("/search"));
  expect(window.location.search).toContain("grace");
});

test("shows the loading state of the recent versions", async () => {
  await show(listing(() => new Promise(() => {})));

  expect(await screen.findByText("正在載入最近開過的版本…")).toBeDefined();
});

test("says that the member has not opened a version", async () => {
  await show();

  expect(await screen.findByText("還沒有開過版本")).toBeDefined();
});

test("says why the recent versions did not load, and tries again", async () => {
  const list = vi
    .fn(() => ok({ versions: opened, isCopy: false }))
    .mockImplementationOnce(failing("unavailable") as never);
  await show(listing(list));

  expect((await screen.findByRole("alert")).textContent).toContain(
    "無法連上 selah",
  );
  fireEvent.click(screen.getByRole("button", { name: "再試一次" }));

  expect(await screen.findByRole("link", { name: "Work 1" })).toBeDefined();
});

test("shows no recent versions on a server that keeps none", async () => {
  await show(listing(failing("notFound")));

  await screen.findByRole("heading", { level: 1, name: "首頁" });
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "最近開過的版本" })).toBeNull(),
  );
  expect(screen.queryByRole("alert")).toBeNull();
});

test("marks offline the versions that are not on the device, and turns the search off", async () => {
  goOffline();
  await show({
    ...listing(() => ok({ versions: opened, isCopy: true })),
    offline: {
      ...readable.offline,
      works: () => ok([{ work, versions: [version] }]),
    },
  });

  const list = await recentList();
  await waitFor(() =>
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((row: Readonly<Pick<Element, "textContent">>) =>
          row.textContent?.includes("需要連線"),
        ),
    ).toEqual([false, true]),
  );
  expect(screen.getByRole<HTMLInputElement>("searchbox").disabled).toBe(true);
});

test.each(["/versions/v1", "/versions/v1/score"])(
  "records the version once when the member opens %s",
  async (path) => {
    const record = vi.fn(() => ok(null));
    await show({ recentVersions: { ...noRecentVersions, record } }, path);

    await waitFor(() => expect(record).toHaveBeenCalledWith("v1"));
    expect(record).toHaveBeenCalledTimes(1);
  },
);

test.each(["/versions/v1", "/versions/v1/score"])(
  "shows %s as usual when the server does not record it",
  async (path) => {
    const record = vi.fn(failing("unavailable"));
    await show({ recentVersions: { ...noRecentVersions, record } }, path);

    await waitFor(() => expect(record).toHaveBeenCalled());
    expect(
      await screen.findByRole("heading", { level: 1, name: /Work 1/ }),
    ).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  },
);

test("records no version that the server did not send", async () => {
  const record = vi.fn(() => ok(null));
  await show(
    {
      recentVersions: { ...noRecentVersions, record },
      version: { ...readable.version, get: failing("notFound") },
    },
    "/versions/v1",
  );

  await screen.findByRole("alert");
  expect(record).not.toHaveBeenCalled();
});

test("shows the next member nothing of the member who signed out", async () => {
  const list = vi
    .fn<LibraryActions["recentVersions"]["list"]>(() => new Promise(() => {}))
    .mockImplementationOnce(() => ok({ versions: opened, isCopy: false }));
  await show(listing(list));
  await screen.findByRole("link", { name: "Work 1" });

  fireEvent.click(screen.getByRole("button", { name: "登出" }));
  fireEvent.change(await screen.findByLabelText(/^Email/), {
    target: { value: "next@example.com" },
  });
  fireEvent.change(screen.getByLabelText(/^密碼/), {
    target: { value: "correct horse battery" },
  });
  fireEvent.click(screen.getByRole("button", { name: "登入" }));

  await screen.findByText("正在載入最近開過的版本…");
  expect(screen.queryByRole("link", { name: "Work 1" })).toBeNull();
});
