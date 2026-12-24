import type { Role } from "@selah/core/domain/role";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import {
  type Changes,
  clientAt,
  closed,
  drawn,
  failing,
  FixedSize,
  ok,
  scoreOf,
  resetScores,
  version,
  work,
} from "./testScorePage";

const show = async (changes: Changes = {}, search = "") =>
  render(await clientAt(`/versions/v1/score${search}`, changes));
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

// The first import of a lazy page can take longer than the 1 second that findBy waits.
beforeAll(async () => {
  await import("./VersionScore");
  await import("./VersionService");
});
beforeEach(resetScores);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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

test("opens on the page of the URL, and starts service mode on the page on view", async () => {
  await show({}, "?type=chord&page=2");
  await screen.findByText("第 2 頁，共 3 頁", { selector: "span" });
  const entries = window.history.length;
  await press("下一頁");

  await press("服事模式");

  await screen.findByRole("button", { name: "離開服事模式" });
  expect(window.location.pathname).toBe("/versions/v1/service");
  expect(window.location.search).toBe("?type=chord&page=3");
  expect(window.history.length).toBe(entries);
});

test.each(["9", "0", "-1", "1.5", "x"])(
  "opens on a page of the score for ?page=%s",
  async (number) => {
    await show({}, `?page=${number}`);

    await screen.findByText(
      number === "9" ? "第 3 頁，共 3 頁" : "第 1 頁，共 3 頁",
      { selector: "span" },
    );
  },
);
