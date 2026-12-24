import type { AppErrorKind } from "@selah/core/application/result";
import type { ScoreDocument } from "@selah/core/application/scoreFile";
import type { MusicWorkSummary } from "@selah/core/domain/library";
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
import { refusedPasskeys } from "./testPasskeys";
import { refusedMembership } from "./testMembership";
import { noLinks } from "./testLinks";
import { noPeople } from "./testPeople";
import { noReauthentication } from "./testReauthentication";
import { refusedTotp } from "./testTotp";
import { noRecentVersions } from "./testRecentVersions";

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });

const work: MusicWorkSummary = {
  id: "w1",
  title: "Work 1",
  versionCount: 1,
  revision: 1,
};
const version: Version = {
  ...undescribedVersion,
  id: "v1",
  catalogNumber: 101,
  copyright: "© Sample",
  lyrics: [{ kind: "verse", label: "V1", text: "First line" }],
  scoreFiles: [
    { id: "f1", scoreType: "staff", format: "pdf", size: 10 },
    { id: "f2", scoreType: "staff", format: "musicxml", size: 10 },
    { id: "f3", scoreType: "chord", format: "pdf", size: 10 },
    { id: "f4", scoreType: "lead", format: "midi", size: 10 },
  ],
};

const closed: string[] = [];
const drawn: (readonly [string, number, number])[] = [];
/** A score file of three pages that fit the reader at 300 pixels wide. */
const scoreOf = (fileId: string): ScoreDocument<HTMLCanvasElement> => ({
  pages: [1, 2, 3].map(() => ({ width: 300, height: 600 })),
  draw: (index, width) => {
    drawn.push([fileId, index, width]);
    return {
      drawn: Promise.resolve(document.createElement("canvas")),
      cancel: () => undefined,
    };
  },
  close: () => void closed.push(fileId),
});

type Changes = Readonly<{
  version?: Partial<Version>;
  role?: Role;
  scoreFiles?: Partial<LibraryActions["scoreFiles"]>;
  get?: LibraryActions["version"]["get"];
  works?: LibraryActions["offline"]["works"];
}>;

const libraryOf = (changes: Changes): LibraryActions => ({
  list: () => ok({ items: [work], nextCursor: null }),
  get: failing("unexpected"),
  search: failing("unexpected"),
  suggest: failing("unexpected"),
  searchFilters: failing("unexpected"),
  create: failing("unexpected"),
  update: failing("unexpected"),
  remove: failing("unexpected"),
  version: {
    get:
      changes.get ??
      (() => ok({ work, version: { ...version, ...changes.version } })),
    create: failing("unexpected"),
    update: failing("unexpected"),
    remove: failing("unexpected"),
  },
  recentVersions: noRecentVersions,
  links: noLinks,
  people: noPeople,
  role: () => ok<Role>(changes.role ?? "viewer"),
  scoreFiles: {
    versions: failing("unexpected"),
    upload: failing("unexpected"),
    read: (fileId) => ok(scoreOf(fileId)),
    download: failing("unexpected"),
    ...changes.scoreFiles,
  },
  offline: {
    save: failing("unexpected"),
    works: changes.works ?? (() => ok([])),
    versions: failing("unexpected"),
  },
});

const show = async (changes: Changes = {}, search = "") => {
  window.history.replaceState(null, "", `/versions/v1/score${search}`);
  const done = () => ok(null);
  render(
    await webApp({
      library: libraryOf(changes),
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

const button = (name: string) =>
  screen.findByRole<HTMLButtonElement>("button", { name });
const press = async (name: string) => fireEvent.click(await button(name));
/** The page on view: the reader also draws the pages beside it, which are inert. */
const page = async () => {
  // On a busy machine the first page takes longer than the 1 second that findBy waits.
  const sheets = await screen.findAllByRole(
    "img",
    { name: /^第 \d 頁$/ },
    { timeout: 4000 },
  );
  const shown = sheets.find(
    (sheet: Readonly<Pick<Element, "closest">>) => !sheet.closest("[inert]"),
  );
  if (!shown) throw new Error("no page on view");
  return shown;
};
const zoom = () =>
  screen.getByRole<HTMLInputElement>("slider", { name: /縮放/ });

// jsdom has no layout: the reader is 400 by 600 pixels.
class FixedSize {
  static width = 400;
  constructor(private readonly onResize: ResizeObserverCallback) {}
  readonly observe = () =>
    this.onResize(
      [
        {
          contentRect: { width: FixedSize.width, height: 600 },
        } as ResizeObserverEntry,
      ],
      this,
    );
  readonly unobserve = () => undefined;
  readonly disconnect = () => undefined;
}

// The first import of a lazy page can take longer than the 1 second that findBy waits.
beforeAll(() => import("./VersionScore"));
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", FixedSize);
  // jsdom has neither.
  HTMLElement.prototype.scrollTo = () => undefined;
  HTMLElement.prototype.getAnimations = () => [];
  FixedSize.width = 400;
  closed.length = 0;
  drawn.length = 0;
  return activate("zh-Hant-TW");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("shows the score type of the URL, and puts the one the member picks in the URL", async () => {
  await show({}, "?type=chord");
  await page();
  expect(drawn[0]?.[0]).toBe("f3");
  const entries = window.history.length;

  const staff = screen.getByRole("tab", { name: "五線譜" });
  staff.focus();
  fireEvent.click(staff);

  await waitFor(() => expect(window.location.search).toBe("?type=staff"));
  await waitFor(() => expect(drawn.at(-1)?.[0]).toBe("f1"));
  expect(closed).toEqual(["f3"]);
  expect(window.history.length).toBe(entries);
  expect(document.activeElement?.textContent).toBe("五線譜");
});

test("shows the first score type for a type that the version does not have", async () => {
  await show({}, "?type=numbered");

  await page();
  expect(drawn[0]?.[0]).toBe("f1");
});

test("turns the pages with the buttons, which keep the focus in the reader", async () => {
  await show();
  await screen.findByText("第 1 頁，共 3 頁", { selector: "span" });
  expect((await button("上一頁")).disabled).toBe(true);

  const next = await button("下一頁");
  next.focus();
  fireEvent.click(next);
  await screen.findByText("第 2 頁，共 3 頁", { selector: "span" });
  fireEvent.click(next);

  await screen.findByText("第 3 頁，共 3 頁", { selector: "span" });
  expect(next.disabled).toBe(true);
  expect(document.activeElement).toBe(await button("上一頁"));
});

test("turns the pages with the keyboard, and pans a zoomed page with the arrow keys", async () => {
  await show();
  const shown = () =>
    screen.getByText(/^第 \d 頁，共 3 頁$/, { selector: "span" });
  const key = async (name: string) =>
    fireEvent.keyDown(await page(), { key: name });

  await key("PageDown");
  expect(shown().textContent).toBe("第 2 頁，共 3 頁");
  await key("ArrowRight");
  expect(shown().textContent).toBe("第 3 頁，共 3 頁");
  await key("PageUp");
  expect(shown().textContent).toBe("第 2 頁，共 3 頁");

  fireEvent.change(zoom(), { target: { value: "2" } });
  await key("ArrowLeft");
  expect(shown().textContent).toBe("第 2 頁，共 3 頁");
});

test("draws the page again at its new width when the member zooms", async () => {
  await show();
  await waitFor(() => expect(drawn[0]).toEqual(["f1", 0, 300]));

  fireEvent.change(zoom(), { target: { value: "2" } });

  await waitFor(() => expect(drawn.at(-1)).toEqual(["f1", 0, 600]));
});

test("still turns the pages after the member fits the page to a width that is no whole number", async () => {
  FixedSize.width = 200.6;
  await show();
  await page();

  fireEvent.click(await button("符合寬度"));

  expect(zoom().value).toBe("1");
  fireEvent.keyDown(await page(), { key: "ArrowRight" });
  await screen.findByText("第 2 頁，共 3 頁", { selector: "span" });
});

test("zooms only the page with two fingers", async () => {
  await show();
  const sheet = await page();
  const touches = (distance: number) => ({
    touches: [
      { clientX: 0, clientY: 0 },
      { clientX: distance, clientY: 0 },
    ],
  });

  fireEvent.touchStart(sheet, touches(100));
  // fireEvent returns false when a listener prevents the default action.
  expect(fireEvent.touchMove(sheet, touches(200))).toBe(false);

  await waitFor(() => expect(zoom().value).toBe("2"));
});

test("downloads a file with a name that says what it is", async () => {
  const download = vi.fn(() => ok(null));
  await show({ scoreFiles: { download } });

  await press("下載 MUSICXML");

  expect(download).toHaveBeenCalledWith("f2", "101 Work 1 五線譜.musicxml");
});

test("says why a download failed", async () => {
  await show({ scoreFiles: { download: failing("notFound") } });

  await press("下載 PDF");

  expect((await screen.findByRole("alert")).textContent).toContain("找不到");
});

test("lists a MIDI file without a reader", async () => {
  await show({}, "?type=lead");

  expect(await screen.findByText("閱讀器只顯示 PDF 檔。")).toBeDefined();
  expect(await button("下載 MIDI")).toBeDefined();
  expect(drawn).toEqual([]);
});

test("links to the lyrics of a version that has them", async () => {
  await show();
  expect(
    (await screen.findByRole("link", { name: "只看歌詞" })).getAttribute(
      "href",
    ),
  ).toBe("/versions/v1/lyrics");
  cleanup();

  await show({ version: { lyrics: [] } });
  await page();
  expect(screen.queryByRole("link", { name: "只看歌詞" })).toBeNull();
});

test.each<[Role, boolean]>([
  ["editor", true],
  ["contributor", false],
  ["viewer", false],
])(
  "says that a version has no score files, and offers a %s the upload: %s",
  async (role, canUpload) => {
    await show({ role, version: { scoreFiles: [] } });

    expect(await screen.findByText("還沒有樂譜檔。")).toBeDefined();
    if (canUpload) await screen.findByRole("form", { name: "上傳樂譜檔" });
    expect(screen.queryAllByRole("form", { name: "上傳樂譜檔" })).toHaveLength(
      canUpload ? 1 : 0,
    );
  },
);

test("reads a saved version offline, where a download needs a connection", async () => {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  await show({
    role: "editor",
    get: failing("unavailable"),
    works: () => ok([{ work, versions: [version] }]),
  });

  await page();
  const files = within(screen.getByRole("list", { name: "樂譜檔" }));
  expect(files.getAllByText("下載需要連線")).toHaveLength(2);
  expect(files.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("form", { name: "上傳樂譜檔" })).toBeNull();

  fireEvent.click(screen.getByRole("tab", { name: "和弦譜" }));
  await waitFor(() => expect(drawn.at(-1)?.[0]).toBe("f3"));
});

test("shows that the version loads, why it failed, and why the score failed", async () => {
  await show({ get: () => new Promise<never>(() => {}) });
  expect(await screen.findByText("正在載入版本…")).toBeDefined();
  cleanup();

  await show({ get: failing("unexpected") });
  expect((await screen.findByRole("alert")).textContent).toContain(
    "伺服器發生錯誤",
  );
  cleanup();

  const answers = [failing("unexpected")(), ok(scoreOf("f1"))];
  await show({ scoreFiles: { read: () => answers.shift()! } });
  expect((await screen.findByRole("alert")).textContent).toContain(
    "伺服器發生錯誤",
  );
  await press("再試一次");
  await page();
});
