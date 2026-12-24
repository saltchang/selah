import type { AppErrorKind } from "@selah/core/application/result";
import type { MusicWork, MusicWorkSummary } from "@selah/core/domain/library";
import type { Role } from "@selah/core/domain/role";
import { undescribedVersion } from "@selah/core/domain/undescribedVersion";
import type { Version, VersionDetails } from "@selah/core/domain/version";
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
import { noReauthentication } from "./testReauthentication";
import { refusedMembership } from "./testMembership";
import { noLinks } from "./testLinks";
import { noPeople } from "./testPeople";
import { refusedTotp } from "./testTotp";

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });
const never = () => new Promise<never>(() => {});

const work: MusicWorkSummary = {
  id: "w1",
  title: "Work 1",
  versionCount: 3,
  revision: 1,
};
const details: MusicWork = {
  ...work,
  subtitle: null,
  year: null,
  background: null,
  interpretation: null,
};
const version: Version = {
  id: "v1",
  catalogNumber: 101,
  kind: "translation",
  language: "nan",
  key: "Eb",
  timeSignature: "3/4",
  bpm: 72,
  copyright: "© Sample\nUsed by permission.",
  lyrics: [
    { kind: "verse", label: "V1", text: "First line\n\nThird line" },
    { kind: "chorus", label: "C", text: "Sing the sample" },
  ],
  revision: 1,
  scoreFiles: [
    { id: "f1", scoreType: "staff", format: "pdf", size: 10 },
    { id: "f2", scoreType: "chord", format: "musicxml", size: 10 },
  ],
};
const arrangement: Version = {
  ...undescribedVersion,
  id: "v2",
  catalogNumber: 215,
  kind: "arrangement",
  language: "en",
  key: "F#m",
  scoreFiles: [],
};
const recording: Version = {
  ...undescribedVersion,
  id: "v3",
  catalogNumber: 216,
  kind: "recording",
  scoreFiles: [],
};
const versions = [version, arrangement, recording];
const found: VersionDetails = { work, version };

const readable: LibraryActions = {
  list: () => ok({ items: [work], nextCursor: null }),
  get: () => ok(details),
  search: failing("unexpected"),
  suggest: failing("unexpected"),
  searchFilters: failing("unexpected"),
  create: failing("unexpected"),
  update: failing("unexpected"),
  remove: failing("unexpected"),
  version: {
    get: () => ok(found),
    create: failing("unexpected"),
    update: failing("unexpected"),
    remove: failing("unexpected"),
  },
  links: noLinks,
  people: noPeople,
  role: () => ok<Role>("editor"),
  scoreFiles: {
    versions: () => ok(versions),
    upload: null,
    read: failing("unexpected"),
  },
  offline: {
    save: failing("unexpected"),
    works: () => ok([]),
    scoreFiles: {
      versions: failing("unexpected"),
      upload: null,
      read: failing("unexpected"),
    },
  },
};

const show = async (
  library: Partial<LibraryActions> = {},
  path = "/versions/v1",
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

const reading = (get: LibraryActions["version"]["get"]) => ({
  version: { ...readable.version, get },
});
const updating = (update: LibraryActions["version"]["update"]) => ({
  version: { ...readable.version, update },
});

const button = (name: string) => screen.findByRole("button", { name });
const press = async (name: string) => fireEvent.click(await button(name));
const field = (label: string) =>
  screen.findByLabelText<HTMLInputElement>((content) =>
    content.startsWith(label),
  );
const fill = async (label: string, value: string) =>
  fireEvent.change(await field(label), { target: { value } });
const choose = async (label: string, option: string) => {
  fireEvent.click(await screen.findByRole("button", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
};
const recordTitle = (name: string) =>
  screen.findByRole("heading", { level: 1, name });
/** The value beside a field's name in the record. */
const valueOf = (label: string) =>
  screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent;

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
    import("./MusicWorkList"),
    import("./MusicWorkDetail"),
    import("./VersionDetail"),
    import("./VersionLyrics"),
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

test("shows a version's fields and score files as a full page at its URL", async () => {
  await show();

  await recordTitle("Work 1");
  expect(
    ["編號", "版本類型", "語言", "調", "拍號", "BPM"].map(valueOf),
  ).toEqual(["101", "翻譯版本", "閩南語", "E♭", "3/4", "72"]);
  expect(screen.getByText(/© Sample/).textContent).toBe(version.copyright);
  expect(screen.getByText("五線譜")).toBeDefined();
  expect(screen.getByText("MUSICXML")).toBeDefined();
  expect(screen.getAllByRole("button", { name: /^打開樂譜/ })).toHaveLength(1);
  expect(screen.queryByRole("dialog")).toBeNull();

  await press("返回");
  await waitFor(() => expect(window.location.pathname).toBe("/works/w1"));
});

test("says which fields a version does not have", async () => {
  await show(
    reading(() =>
      ok({
        work,
        version: {
          ...undescribedVersion,
          id: "v1",
          catalogNumber: 9,
          scoreFiles: [],
        },
      }),
    ),
  );

  await recordTitle("Work 1");
  expect(
    ["編號", "版本類型", "語言", "調", "拍號", "BPM"].map(valueOf),
  ).toEqual(["9", "翻譯版本", "未填寫", "未填寫", "未填寫", "未填寫"]);
  expect(screen.getByText("還沒有版權聲明。")).toBeDefined();
  expect(screen.getByText("還沒有樂譜檔。")).toBeDefined();
  expect(screen.getByText("還沒有歌詞。")).toBeDefined();
  expect(screen.queryByRole("link", { name: "只看歌詞" })).toBeNull();
});

test("shows the sections of the lyrics in their order, in the language of the version", async () => {
  await show();

  const verse = await screen.findByRole("group", { name: "V1 · 主歌" });
  const chorus = screen.getByRole("group", { name: "C · 副歌" });
  expect(
    verse.compareDocumentPosition(chorus) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(within(verse).getByText("Third line")).toBeDefined();
  expect(verse.closest("[lang]")?.getAttribute("lang")).toBe("nan");
  expect(
    screen.getByRole("link", { name: "只看歌詞" }).getAttribute("href"),
  ).toBe("/versions/v1/lyrics");
});

const lyricsPath = "/versions/v1/lyrics";

test("shows only the lyrics, and jumps to a section by its label", async () => {
  // jsdom has no scrollIntoView.
  const scrollIntoView = vi.fn();
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
  await show({}, lyricsPath);

  await recordTitle("Work 1");
  const chorus = screen.getByRole("group", { name: "C · 副歌" });
  expect(chorus.closest("[lang]")?.getAttribute("lang")).toBe("nan");
  expect(screen.getByText(/© Sample/).textContent).toBe(version.copyright);
  expect(screen.queryByText("五線譜")).toBeNull();
  expect(screen.queryByText("3/4")).toBeNull();
  expect(screen.queryByRole("button", { name: "編輯" })).toBeNull();

  const sections = within(screen.getByRole("navigation", { name: "段落" }));
  fireEvent.click(sections.getByRole("link", { name: "C" }));
  expect(scrollIntoView.mock.contexts).toEqual([chorus]);
  expect(document.activeElement).toBe(chorus);

  await press("返回");
  await waitFor(() => expect(window.location.pathname).toBe("/versions/v1"));
});

test("opens the lyrics from the side panel in the side panel, with a way back to the version", async () => {
  const panel = await openFromPanel();
  fireEvent.click(await within(panel).findByRole("link", { name: "只看歌詞" }));
  await screen.findByRole("navigation", { name: "段落" });
  expect(window.location.pathname).toBe(lyricsPath);

  fireEvent.click(screen.getByRole("link", { name: "編號 101" }));
  await screen.findByText("閩南語");
  expect(window.location.pathname).toBe("/versions/v1");
  await press("關閉");
  await waitFor(() => expect(window.location.pathname).toBe("/"));
});

test("shows on the lyrics' page that it loads, why it failed, and that there are none", async () => {
  await show(reading(never), lyricsPath);
  expect(await screen.findByText("正在載入版本…")).toBeDefined();
  cleanup();

  const answers = [
    failing("unexpected"),
    () => ok({ work, version: { ...version, lyrics: [] } }),
  ];
  await show(
    reading(() => answers.shift()!()),
    lyricsPath,
  );
  expect((await screen.findByRole("alert")).textContent).toContain(
    "伺服器發生錯誤",
  );
  await press("再試一次");
  expect(await screen.findByText("還沒有歌詞。")).toBeDefined();
  expect(screen.queryByRole("navigation", { name: "段落" })).toBeNull();
});

test("shows the lyrics of a saved version offline", async () => {
  goOffline();
  await show(
    {
      ...reading(failing("unavailable")),
      offline: { ...readable.offline, works: () => ok([{ work, versions }]) },
    },
    lyricsPath,
  );

  expect(await screen.findByText("Sing the sample")).toBeDefined();
});

test("opens a score file in the version", async () => {
  const read = vi.fn(() => ok([document.createElement("canvas")]));
  await show({ scoreFiles: { ...readable.scoreFiles, read } });

  await press("打開樂譜：五線譜");

  await screen.findByRole("region", { name: "閱讀五線譜" });
  expect(read).toHaveBeenCalledWith("f1", expect.anything());
});

test("groups a work's versions by their kind", async () => {
  await show({}, "/works/w1");

  const language = await screen.findByRole("region", { name: "語言版本" });
  expect(within(language).getByText("1 個版本")).toBeDefined();
  expect(
    within(language)
      .getByRole("link", { name: "編號 101" })
      .getAttribute("href"),
  ).toBe("/versions/v1");
  expect(within(language).getByText("E♭")).toBeDefined();
  const arrangements = screen.getByRole("region", { name: "編曲版本" });
  expect(
    within(arrangements)
      .getAllByRole("link")
      .map(
        ({ textContent }: Readonly<Pick<Element, "textContent">>) =>
          textContent,
      ),
  ).toEqual(["編號 215", "編號 216"]);
  expect(within(arrangements).getByText("編曲版本 · 英文")).toBeDefined();
  expect(within(arrangements).getByText("F♯m")).toBeDefined();
});

test("opens a version from a full page as a full page", async () => {
  await show({}, "/works/w1");

  fireEvent.click(await screen.findByRole("link", { name: "編號 101" }));

  await waitFor(() => expect(window.location.pathname).toBe("/versions/v1"));
  await screen.findByText("閩南語");
  expect(screen.queryByRole("dialog")).toBeNull();
});

const openFromPanel = async () => {
  await show({}, "/");
  const work = await screen.findByRole("link", { name: "Work 1" });
  work.focus();
  fireEvent.click(work);
  const panel = await screen.findByRole("dialog", { name: "Work 1" });
  const opened = await within(panel).findByRole("link", { name: "編號 101" });
  opened.focus();
  fireEvent.click(opened);
  return screen.findByRole("dialog", { name: "Work 1，編號 101" });
};

test("opens a version from the side panel in the side panel, and closes to the list", async () => {
  const panel = await openFromPanel();
  expect(window.location.pathname).toBe("/versions/v1");
  expect(await within(panel).findByText("閩南語")).toBeDefined();

  await press("關閉");

  await waitFor(() => expect(window.location.pathname).toBe("/"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("returns the focus to the link in the list when the member closes a version (#111)", async () => {
  await openFromPanel();

  await press("關閉");

  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole("link", { name: "Work 1" }),
    ),
  );
});

test("names a language that the browser has no name for (#111)", async () => {
  vi.spyOn(Intl.DisplayNames.prototype, "of").mockImplementation((tag) => tag);
  await show();

  await recordTitle("Work 1");
  expect(valueOf("語言")).toBe("閩南語");
});

test("goes back to the work in the side panel, which also closes to the list", async () => {
  const panel = await openFromPanel();

  fireEvent.click(within(panel).getByRole("link", { name: "Work 1" }));
  await screen.findByRole("dialog", { name: "Work 1" });
  expect(window.location.pathname).toBe("/works/w1");

  await press("關閉");
  await waitFor(() => expect(window.location.pathname).toBe("/"));
});

test("shows the loading state, and that the version does not exist", async () => {
  await show(reading(never));
  expect(await screen.findByText("正在載入版本…")).toBeDefined();
  cleanup();

  await show(reading(failing("notFound")));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "找不到這個版本。",
  );
});

test("says why a version could not load, and tries again", async () => {
  const answers = [failing("unexpected"), () => ok(found)];
  await show(reading(() => answers.shift()!()));

  expect((await screen.findByRole("alert")).textContent).toContain(
    "伺服器發生錯誤",
  );
  await press("再試一次");
  await recordTitle("Work 1");
});

test.each<Role>(["contributor", "viewer"])(
  "offers a %s no way to change a version",
  async (role) => {
    await show({ role: () => ok(role) });
    await recordTitle("Work 1");

    expect(screen.queryByRole("button", { name: "編輯" })).toBeNull();
  },
);

test("saves each field and shows the new values", async () => {
  const updates: unknown[] = [];
  await show(
    updating((target, change) => {
      updates.push([target.id, target.revision, change]);
      return ok({ work, version: { ...version, ...change, revision: 2 } });
    }),
  );

  await press("編輯");
  await fill("編號", "300");
  await choose("翻譯版本 版本類型", "編曲版本");
  await choose("閩南語 語言", "未填寫");
  await fill("調", "F♯m");
  await fill("拍號", "6/8");
  await fill("BPM", "");
  await fill("版權聲明", "New notice");
  await press("儲存");

  await waitFor(() => expect(valueOf("編號")).toBe("300"));
  expect(updates).toEqual([
    [
      "v1",
      1,
      {
        catalogNumber: 300,
        kind: "arrangement",
        language: null,
        key: "F#m",
        timeSignature: "6/8",
        bpm: null,
        copyright: "New notice",
      },
    ],
  ]);
  expect(["版本類型", "語言", "調", "拍號", "BPM"].map(valueOf)).toEqual([
    "編曲版本",
    "未填寫",
    "F♯m",
    "6/8",
    "未填寫",
  ]);
  expect(document.activeElement).toBe(await recordTitle("Work 1"));
});

const fieldsOf = (section: string) =>
  within(screen.getByRole("group", { name: section }));

test("adds, changes and deletes sections of the lyrics", async () => {
  const update = vi.fn<LibraryActions["version"]["update"]>((_, change) =>
    ok({ work, version: { ...version, ...change, revision: 2 } }),
  );
  await show(updating(update));

  await press("編輯");
  fireEvent.change(fieldsOf("C").getByLabelText(/^文字/), {
    target: { value: "Sing another sample\n" },
  });
  await press("刪除 V1");
  expect(document.activeElement).toBe(await button("新增段落"));
  await press("新增段落");
  const label = fieldsOf("段落 2").getByLabelText(/^標籤/);
  await waitFor(() => expect(document.activeElement).toBe(label));
  fireEvent.change(fieldsOf("段落 2").getByLabelText(/^文字/), {
    target: { value: "The end" },
  });
  fireEvent.change(label, { target: { value: "B" } });
  await press("主歌 段落類型");
  fireEvent.click(await screen.findByRole("option", { name: "橋段" }));
  await press("儲存");

  expect(await screen.findByRole("group", { name: "B · 橋段" })).toBeDefined();
  expect(update.mock.calls[0]?.[1]).toEqual({
    lyrics: [
      { kind: "chorus", label: "C", text: "Sing another sample" },
      { kind: "bridge", label: "B", text: "The end" },
    ],
  });
});

test("shows an error beside a section without a label or a text", async () => {
  const update = vi.fn(failing("unexpected"));
  await show(updating(update));

  await press("編輯");
  await press("新增段落");
  await press("儲存");

  expect(
    await screen.findByText("請輸入 1 到 20 個字元的標籤。"),
  ).toBeDefined();
  expect(screen.getByText(/^請輸入文字。/)).toBeDefined();
  expect(document.activeElement).toBe(
    fieldsOf("段落 3").getByLabelText(/^標籤/),
  );
  expect(update).not.toHaveBeenCalled();
});

test("keeps a language that the form does not list", async () => {
  const update = vi.fn<LibraryActions["version"]["update"]>((_, change) =>
    ok({ work, version: { ...version, ...change } }),
  );
  await show({
    version: {
      ...readable.version,
      get: () => ok({ work, version: { ...version, language: "fr" } }),
      update,
    },
  });

  await press("編輯");
  await button("法文 語言");
  await fill("BPM", "80");
  await press("儲存");

  await waitFor(() => expect(update.mock.calls[0]?.[1]).toEqual({ bpm: 80 }));
});

test("shows an error beside each invalid field and focuses the first", async () => {
  const update = vi.fn(failing("unexpected"));
  await show(updating(update));

  await press("編輯");
  await fill("編號", "0");
  await fill("調", "H");
  await fill("拍號", "3/5");
  await fill("BPM", "fast");
  await press("儲存");

  expect(
    await screen.findByText("請輸入 1 到 2,147,483,647 的整數。"),
  ).toBeDefined();
  expect(screen.getByText("請輸入調，例如 C、Eb 或 F#m。")).toBeDefined();
  expect(screen.getByText("請輸入拍號，例如 4/4 或 6/8。")).toBeDefined();
  expect(screen.getByText("請輸入 20 到 400 的整數。")).toBeDefined();
  expect(document.activeElement).toBe(await field("編號"));
  expect(update).not.toHaveBeenCalled();
});

test("says beside the number that another version has it", async () => {
  await show(updating(failing("catalogNumberTaken")));

  await press("編輯");
  await fill("編號", "215");
  await press("儲存");

  expect(await screen.findByText("另一個版本已使用這個編號。")).toBeDefined();
  const number = await field("編號");
  expect(number.value).toBe("215");
  expect(number.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(number);
  expect(screen.queryByRole("alert")).toBeNull();

  await fill("編號", "300");
  expect(screen.queryByText("另一個版本已使用這個編號。")).toBeNull();
});

test("asks the member to reload a version that someone else changed first", async () => {
  const theirs = { work, version: { ...version, bpm: 99, revision: 2 } };
  const reads = [found, theirs];
  await show({
    version: {
      get: () => ok(reads.shift()!),
      create: failing("unexpected"),
      update: failing("conflict"),
      remove: failing("unexpected"),
    },
  });

  await press("編輯");
  await fill("BPM", "80");
  await press("儲存");

  expect((await screen.findByRole("alert")).textContent).toContain(
    "這個版本已被修改，你的修改沒有儲存。",
  );
  expect((await field("BPM")).value).toBe("80");

  await press("重新載入");
  await waitFor(() => expect(valueOf("BPM")).toBe("99"));
});

test("shows a saved version offline, opens its score, and turns editing off", async () => {
  goOffline();
  const read = vi.fn(() => ok([document.createElement("canvas")]));
  await show({
    ...reading(failing("unavailable")),
    offline: {
      ...readable.offline,
      works: () => ok([{ work, versions }]),
      scoreFiles: { ...readable.offline.scoreFiles, read },
    },
  });

  await recordTitle("Work 1");
  expect(
    ["編號", "版本類型", "語言", "調", "拍號", "BPM"].map(valueOf),
  ).toEqual(["101", "翻譯版本", "閩南語", "E♭", "3/4", "72"]);
  expect(
    screen.getByText("目前離線。連線後才能修改作品與版本。"),
  ).toBeDefined();
  expect((await button("編輯")).hasAttribute("disabled")).toBe(true);

  await press("打開樂譜：五線譜");
  await waitFor(() => expect(read).toHaveBeenCalled());
});

test("says that selah cannot be reached when the device has no copy of the version", async () => {
  await show({
    ...reading(failing("unavailable")),
    offline: {
      ...readable.offline,
      works: () => ok([{ work, versions: [arrangement] }]),
    },
  });

  expect((await screen.findByRole("alert")).textContent).toContain(
    "無法連上 selah。",
  );
});

const asAdministrator = { role: () => ok<Role>("administrator") };
const severalVersions = { work: { ...work, versionCount: 3 }, version };
const deleteVersion = async () => {
  await press("刪除");
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "刪除" }));
};

test("deletes the version after a confirmation and shows its work", async () => {
  const removed: string[] = [];
  await show({
    ...asAdministrator,
    version: {
      ...readable.version,
      get: () => ok(severalVersions),
      remove: (id) => {
        removed.push(id);
        return ok(null);
      },
    },
  });

  await deleteVersion();

  expect(await recordTitle(work.title)).toBeDefined();
  expect(window.location.pathname).toBe(`/works/${work.id}`);
  expect(removed).toEqual(["v1"]);
});

test("says that the only version stays when the server refuses the deletion", async () => {
  await show({
    ...asAdministrator,
    version: {
      ...readable.version,
      get: () => ok(severalVersions),
      remove: failing("alreadyExists"),
    },
  });

  await deleteVersion();

  expect((await screen.findByRole("alert")).textContent).toBe(
    "這是作品唯一的版本，所以 selah 不能刪除它。",
  );
});

test("does not offer to delete the only version of a work", async () => {
  await show({
    ...asAdministrator,
    ...reading(() => ok({ work: { ...work, versionCount: 1 }, version })),
  });

  await button("編輯");
  expect(screen.queryByRole("button", { name: "刪除" })).toBeNull();
});

test("does not offer an editor to delete a version", async () => {
  await show(reading(() => ok(severalVersions)));

  await button("編輯");
  expect(screen.queryByRole("button", { name: "刪除" })).toBeNull();
});
