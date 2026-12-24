import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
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
  render(await clientAt(`/versions/v1/service${search}`, changes));
const button = (name: string) =>
  screen.findByRole<HTMLButtonElement>("button", { name });
const press = async (name: string) => fireEvent.click(await button(name));
const saved = { works: () => ok([{ work, versions: [version] }]) };
const sheet = () =>
  document.querySelector('[role="tabpanel"]:not([inert]) [role="img"]');
// On a busy machine a page takes longer than the 1 second that waitFor waits.
const showsPage = (number: number) =>
  waitFor(
    () => expect(sheet()?.getAttribute("aria-label")).toBe(`第 ${number} 頁`),
    { timeout: 4000 },
  );
const place = () => window.location.pathname + window.location.search;

const colorScheme = () =>
  document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');

// The first import of a lazy page can take longer than the 1 second that findBy waits.
beforeAll(async () => {
  await import("./VersionService");
  await import("./VersionScore");
});
beforeEach(resetScores);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
beforeEach(() => {
  // jsdom has no layout, so the area of a tap is as large as the reader.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, FixedSize.width, 600),
  );
});

test.each([
  ["ArrowRight", "ArrowLeft"],
  ["PageDown", "PageUp"],
  [" ", "PageUp"],
])(
  "turns to the next page with the key %j and back with %j, wherever the focus is",
  async (next, previous) => {
    await show(saved);
    await showsPage(1);

    fireEvent.keyDown(document.body, { key: next });
    await showsPage(2);
    await waitFor(() => expect(place()).toContain("page=2"));
    fireEvent.keyDown(document.body, { key: previous });
    await showsPage(1);
  },
);

test("puts only the page that the member stops on in the URL", async () => {
  await show(saved);
  await showsPage(1);
  const replace = vi.spyOn(window.history, "replaceState");

  fireEvent.keyDown(document.body, { key: "PageDown" });
  fireEvent.keyDown(document.body, { key: "PageDown" });

  await showsPage(3);
  await waitFor(() => expect(place()).toContain("page=3"));
  expect(JSON.stringify(replace.mock.calls)).not.toContain("page=2");
});

test("keeps the last page on view when the member turns on", async () => {
  await show(saved, "?page=3");
  await showsPage(3);

  fireEvent.keyDown(document.body, { key: "PageDown" });

  await showsPage(3);
});

test("the space bar on a button presses only that button", async () => {
  await show(saved);
  await showsPage(1);
  const theme = await button("深色主題");
  theme.focus();

  fireEvent.keyDown(theme, { key: " " });
  fireEvent.keyUp(theme, { key: " " });

  await showsPage(1);
});

test("turns the pages with a tap on the right and left, and not in the middle", async () => {
  await show(saved);
  await showsPage(1);
  const tap = (clientX: number) =>
    fireEvent.click(sheet() ?? document.body, { clientX });

  tap(390);
  await showsPage(2);
  tap(200);
  await showsPage(2);
  tap(10);
  await showsPage(1);
});

test("changes the score type from its first page, and stays in service mode", async () => {
  await show(saved, "?type=staff&page=2");
  await showsPage(2);

  await press("五線譜");
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "和弦譜" }));

  await waitFor(() => expect(drawn.at(-1)?.[0]).toBe("f3"));
  await showsPage(1);
  expect(closed).toEqual(["f1"]);
  await waitFor(() =>
    expect(place()).toBe("/versions/v1/service?type=chord&page=1"),
  );
  expect(await screen.findByText("服事模式 · 和弦譜")).toBeDefined();
});

test("changes the theme, and gives the theme of the system back on leaving", async () => {
  document.head.insertAdjacentHTML(
    "beforeend",
    '<meta name="color-scheme" content="light dark">',
  );
  await show(saved);
  await showsPage(1);

  await press("深色主題");
  expect(colorScheme()?.content).toBe("dark");
  await press("深色主題");
  expect(colorScheme()?.content).toBe("light");
  await press("離開服事模式");

  await screen.findByRole("button", { name: "服事模式" });
  expect(colorScheme()?.content).toBe("light dark");
  colorScheme()?.remove();
});

test.each<[string, () => unknown]>([
  ["the button", () => press("離開服事模式")],
  ["Esc", () => fireEvent.keyDown(document.body, { key: "Escape" })],
  [
    "the end of the full screen",
    () => fireEvent(document, new Event("fullscreenchange")),
  ],
])("goes back to the same page of the score with %s", async (_name, leave) => {
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    value: null,
  });
  await show(saved, "?type=chord&page=2");
  await showsPage(2);
  const entries = window.history.length;
  fireEvent.keyDown(document.body, { key: "PageDown" });
  await showsPage(3);

  await leave();

  await screen.findByText("第 3 頁，共 3 頁", { selector: "span" });
  expect(place()).toBe("/versions/v1/score?type=chord&page=3");
  expect(window.history.length).toBe(entries);
});

test("saves a work that the device does not have, once", async () => {
  const save = vi.fn(() => ok(null));
  await show({ save });
  await showsPage(1);

  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save).toHaveBeenCalledWith(work);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("does not save a work that the device has", async () => {
  const save = vi.fn(() => ok(null));
  await show({ ...saved, save });
  await showsPage(1);

  expect(save).not.toHaveBeenCalled();
});

test("says that the work is not available offline when the save fails, and still shows the score", async () => {
  await show({ save: failing("storageFailed") });

  expect((await screen.findByRole("alert")).textContent).toBe(
    "「Work 1」無法離線使用。",
  );
  await showsPage(1);
});

test("shows a saved version before the server answers, from the device", async () => {
  const read = vi.fn((fileId: string) => ok(scoreOf(fileId)));
  await show({
    ...saved,
    get: () => new Promise<never>(() => {}),
    scoreFiles: { read },
  });

  await showsPage(1);
  expect(read.mock.calls).toEqual([["f1", "device"]]);
});

test("reads a file that changed on the server from the server", async () => {
  const read = vi.fn((fileId: string) => ok(scoreOf(fileId)));
  await show({
    ...saved,
    version: {
      scoreFiles: [{ id: "f1", scoreType: "staff", format: "pdf", size: 11 }],
    },
    scoreFiles: { read },
  });

  await waitFor(() => expect(read.mock.calls.at(-1)).toEqual(["f1", "server"]));
  await showsPage(1);
});

test("keeps the screen on, also after the page was out of view, until the member leaves", async () => {
  const release = vi.fn(() => Promise.resolve());
  const request = vi.fn(() => Promise.resolve({ release }));
  Object.defineProperty(navigator, "wakeLock", {
    configurable: true,
    value: { request },
  });
  await show(saved);
  await showsPage(1);
  expect(request).toHaveBeenCalledWith("screen");

  const before = request.mock.calls.length;
  await act(async () => fireEvent(document, new Event("visibilitychange")));
  expect(request).toHaveBeenCalledTimes(before + 1);
  release.mockClear();
  await press("離開服事模式");

  await waitFor(() => expect(release).toHaveBeenCalled());
  Reflect.deleteProperty(navigator, "wakeLock");
});

test("shows that the version loads, why it failed, that it has no score, and why the score failed", async () => {
  await show({ get: () => new Promise<never>(() => {}) });
  expect(await screen.findByText("正在載入版本…")).toBeDefined();
  expect(await button("離開服事模式")).toBeDefined();
  cleanup();

  await show({ get: failing("unexpected") });
  expect((await screen.findByRole("alert")).textContent).toContain(
    "伺服器發生錯誤",
  );
  cleanup();

  await show({ version: { scoreFiles: [] } });
  expect(await screen.findByText("還沒有樂譜檔。")).toBeDefined();
  cleanup();

  await show({ version: { scoreFiles: version.scoreFiles.slice(3) } });
  expect(await screen.findByText("閱讀器只顯示 PDF 檔。")).toBeDefined();
  cleanup();

  const answers = [failing("unexpected")(), ok(scoreOf("f1"))];
  await show({ ...saved, scoreFiles: { read: () => answers.shift()! } });
  expect((await screen.findByRole("alert")).textContent).toContain(
    "伺服器發生錯誤",
  );
  await press("再試一次");
  await showsPage(1);
});
