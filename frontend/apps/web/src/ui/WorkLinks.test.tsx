import type { AppErrorKind } from "@selah/core/application/result";
import type { MusicWork } from "@selah/core/domain/library";
import type {
  RelatedWork,
  ScriptureReference,
  Theme,
} from "@selah/core/domain/link";
import type { Role } from "@selah/core/domain/role";
import { noFilters, searchFor } from "@selah/core/domain/search";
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
import { focusManager } from "@tanstack/react-query";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { webApp } from "./App";
import type { LibraryActions } from "./MusicWorkList";
import { noLinks } from "./testLinks";
import { noReauthentication } from "./testReauthentication";
import { refusedMembership } from "./testMembership";
import { noPeople } from "./testPeople";
import { refusedPasskeys } from "./testPasskeys";
import { refusedTotp } from "./testTotp";

type Links = LibraryActions["links"];

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });
const never = () => new Promise<never>(() => {});

const hymn: MusicWork = {
  id: "w1",
  title: "Work 1",
  versionCount: 0,
  revision: 1,
  subtitle: null,
  year: null,
  background: null,
  interpretation: null,
};
const grace: Theme = { id: "t1", name: "恩典" };
const praise: Theme = { id: "t2", name: "讚美" };
const ephesians: ScriptureReference = {
  id: "r1",
  book: "EPH",
  startChapter: 2,
  startVerse: 8,
  endChapter: 2,
  endVerse: 9,
};
const other: RelatedWork = { id: "w2", title: "Work 2", subtitle: "Second" };
const third: RelatedWork = { id: "w3", title: "Work 3", subtitle: null };

const linked: Links = {
  ...noLinks,
  themes: () => ok([grace, praise]),
  themesOf: () => ok([grace]),
  referencesOf: () => ok([ephesians]),
  relatedTo: () => ok([other]),
};

const show = async (
  links: Partial<Links> = {},
  library: Partial<LibraryActions> = {},
  path = "/works/w1",
) => {
  window.history.replaceState(null, "", path);
  const done = () => ok(null);
  render(
    await webApp({
      library: {
        list: () => ok({ items: [hymn], nextCursor: null }),
        get: () => ok(hymn),
        suggest: failing("unexpected"),
        search: () =>
          ok({
            themes: [],
            people: [],
            items: [hymn, other, third].map(({ id, title, subtitle }) => ({
              work: { id, title, subtitle },
              versions: [],
            })),
            nextCursor: null,
          }),
        searchFilters: () => ok({ ...noFilters, bpm: null }),
        create: failing("unexpected"),
        update: failing("unexpected"),
        remove: failing("unexpected"),
        version: {
          get: failing("unexpected"),
          create: failing("unexpected"),
          update: failing("unexpected"),
          remove: failing("unexpected"),
        },
        links: { ...linked, ...links },
        people: noPeople,
        role: () => ok<Role>("editor"),
        scoreFiles: {
          versions: () => ok([]),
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
        ...library,
      },
      reauthentication: noReauthentication,
      membership: refusedMembership,
      totp: refusedTotp,
      passkeys: refusedPasskeys,
      identity: {
        setPassword: done,
        signIn: failing("unexpected"),
        finishSignIn: failing("unexpected"),
        signOut: done,
        listSignInProviders: () => ok([]),
        signInMethods: () => ok({ signInLink: false, passkey: false }),
        requestSignInLink: done,
        signInWithLink: failing("unexpected"),
        signInWithPasskey: failing("unexpected"),
      },
      setupToken: null,
      signInLinkToken: null,
      authorizeApp: failing("unexpected"),
      offer: null,
    }),
  );
};

const section = async (name: string) =>
  within(await screen.findByRole("region", { name }));
const press = async (name: string) =>
  fireEvent.click(await screen.findByRole("button", { name }));
const type = (label: string, value: string) => {
  const input = screen.getByLabelText<HTMLInputElement>(
    (text) => text.startsWith(label),
    { selector: "input" },
  );
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const chooseBook = async (name: string) => {
  const input = screen.getByRole("combobox", { name: "書卷" });
  // The options open only while the field has the focus.
  act(() => input.focus());
  fireEvent.change(input, { target: { value: name } });
  fireEvent.click(await screen.findByRole("option", { name }));
};

// jsdom has no IntersectionObserver, with which the side panel and the results watch an edge.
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
    import("./SearchResults"),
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

test("shows the themes, the scripture references and the related works", async () => {
  await show();

  const theme = await (await section("主題")).findByRole("link");
  expect(theme.textContent).toBe("恩典");
  expect(theme.getAttribute("href")).toBe(
    `/search?theme=${encodeURIComponent("恩典")}`,
  );
  expect(
    await (await section("經文出處")).findByText("以弗所書 2:8–9"),
  ).toBeDefined();
  const related = await section("相關的作品");
  expect(
    (await related.findByRole("link", { name: "Work 2" })).getAttribute("href"),
  ).toBe("/works/w2");
  expect(related.getByText("Second")).toBeDefined();
});

test("names the book in the language of the client", async () => {
  await activate("en");
  await show();

  expect(await screen.findByText("Ephesians 2:8–9")).toBeDefined();
});

test("shows the loading, empty and error states of each section", async () => {
  await show({ themesOf: never, referencesOf: never, relatedTo: never });
  for (const name of ["主題", "經文出處", "相關的作品"])
    expect(await screen.findByText(`正在載入${name}…`)).toBeDefined();
  cleanup();

  await show(noLinks);
  for (const name of ["主題", "經文出處", "相關的作品"])
    expect(await screen.findByText(`還沒有${name}。`)).toBeDefined();
  cleanup();

  const answers = [failing("unexpected"), () => ok([grace])];
  await show({ themesOf: () => answers.shift()!() });
  const themes = await section("主題");
  expect((await themes.findByRole("alert")).textContent).toContain(
    "伺服器發生錯誤",
  );
  await press("再試一次");
  expect(await themes.findByRole("link", { name: "恩典" })).toBeDefined();
});

test("shows no links from a server that is older than the App", async () => {
  await show({
    themesOf: failing("notFound"),
    referencesOf: failing("notFound"),
    relatedTo: failing("notFound"),
  });

  // The sections show with the title, and then load.
  await screen.findByRole("heading", { name: "Work 1", level: 1 });
  await waitFor(() => {
    for (const name of ["主題", "經文出處", "相關的作品"])
      expect(screen.queryByRole("region", { name })).toBeNull();
  });
});

test.each<Role>(["contributor", "viewer"])(
  "offers a %s no way to change the links",
  async (role) => {
    await show({}, { role: () => ok(role) });
    await screen.findByRole("link", { name: "恩典" });

    expect(screen.queryByRole("button", { name: /^編輯/u })).toBeNull();
  },
);

test("adds a new theme and removes one", async () => {
  let themes: readonly Theme[] = [grace];
  const addTheme = vi.fn<Links["addTheme"]>((_work, name) => {
    const added = { id: "t9", name };
    themes = [...themes, added];
    return ok(added);
  });
  const removeTheme = vi.fn<Links["removeTheme"]>((_work, id) => {
    themes = themes.filter((theme) => theme.id !== id);
    return ok(null);
  });
  await show({ themesOf: () => ok(themes), addTheme, removeTheme });

  await press("編輯主題");
  await screen.findByRole("combobox", { name: /^新增主題/u });
  type("新增主題", " 救恩 ");
  await press("新增");
  expect(await screen.findByRole("link", { name: "救恩" })).toBeDefined();
  expect(addTheme).toHaveBeenCalledWith("w1", "救恩");
  expect(screen.getByText("已新增「救恩」。")).toBeDefined();

  await press("移除「恩典」");
  await waitFor(() =>
    expect(screen.queryByRole("link", { name: "恩典" })).toBeNull(),
  );
  expect(removeTheme).toHaveBeenCalledWith("w1", "t1");
  expect(document.activeElement).toBe(
    screen.getByRole("region", { name: "主題" }),
  );
  await press("完成");
  expect(screen.queryByRole("button", { name: "移除「救恩」" })).toBeNull();
});

test("offers the themes that the work does not have", async () => {
  await show();

  await press("編輯主題");
  fireEvent.click(
    await screen.findByRole("button", { name: /新增主題/u, expanded: false }),
  );

  expect(await screen.findByRole("option", { name: "讚美" })).toBeDefined();
  expect(screen.queryByRole("option", { name: "恩典" })).toBeNull();
});

test("lets the member type a new theme when the themes do not load", async () => {
  let fail = (): void => undefined;
  const themes = vi.fn<Links["themes"]>(
    () =>
      new Promise((resolve) => {
        fail = () => resolve({ ok: false, error: { kind: "unexpected" } });
      }),
  );
  await show({ themes });

  await press("編輯主題");
  expect(await screen.findByText("正在載入主題…")).toBeDefined();
  expect(screen.queryByRole("combobox")).toBeNull();
  fail();

  const field = await screen.findByRole("combobox", { name: /^新增主題/u });
  act(() => field.focus());
  // The themes load again when the member returns to the window.
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  await waitFor(() => expect(themes).toHaveBeenCalledTimes(2));
  expect(document.activeElement).toBe(field);
  focusManager.setFocused(undefined);
});

test("refuses a theme without a name beside its field", async () => {
  const addTheme = vi.fn(linked.addTheme);
  await show({ addTheme });

  await press("編輯主題");
  await press("新增");

  expect(
    await screen.findByText("請輸入 1 到 50 個字元的主題。"),
  ).toBeDefined();
  expect(document.activeElement).toBe(
    screen.getByRole("combobox", { name: /^新增主題/u }),
  );
  expect(addTheme).not.toHaveBeenCalled();
});

test("says why a change failed", async () => {
  await show({ removeTheme: failing("forbidden") });

  await press("編輯主題");
  await press("移除「恩典」");

  expect((await screen.findByRole("alert")).textContent).toBe(
    "你的權限角色不能做這件事。",
  );
  expect(screen.getByRole("link", { name: "恩典" })).toBeDefined();
});

test("adds a scripture reference and removes one", async () => {
  let references: readonly ScriptureReference[] = [ephesians];
  const addReference = vi.fn<Links["addReference"]>((_work, passage) => {
    const added = { ...passage, id: "r2" };
    references = [...references, added];
    return ok(added);
  });
  const removeReference = vi.fn<Links["removeReference"]>((_work, id) => {
    references = references.filter((reference) => reference.id !== id);
    return ok(null);
  });
  await show({
    referencesOf: () => ok(references),
    addReference,
    removeReference,
  });

  await press("編輯經文出處");
  await chooseBook("詩篇");
  type("開始的章", "23");
  await press("新增經文出處");
  expect(await screen.findByText("詩篇 23")).toBeDefined();
  expect(addReference).toHaveBeenCalledWith("w1", {
    book: "PSA",
    startChapter: 23,
    startVerse: null,
    endChapter: 23,
    endVerse: null,
  });

  await press("移除「以弗所書 2:8–9」");
  await waitFor(() => expect(screen.queryByText("以弗所書 2:8–9")).toBeNull());
  expect(removeReference).toHaveBeenCalledWith("w1", "r1");
});

test("offers only the books that match the typed text", async () => {
  await show();

  await press("編輯經文出處");
  const input = screen.getByRole("combobox", { name: "書卷" });
  act(() => input.focus());
  fireEvent.change(input, { target: { value: "以弗" } });

  expect(await screen.findByRole("option", { name: "以弗所書" })).toBeDefined();
  expect(screen.queryByRole("option", { name: "創世記" })).toBeNull();
});

test("keeps what the member types while a reference is saved", async () => {
  let finish = (): void => undefined;
  await show({
    addReference: () =>
      new Promise((resolve) => {
        finish = () => resolve({ ok: true, value: ephesians });
      }),
  });

  await press("編輯經文出處");
  await chooseBook("以弗所書");
  type("開始的章", "2");
  await press("新增經文出處");
  type("開始的章", "3");
  finish();

  expect(await screen.findByText("已新增「以弗所書 2」。")).toBeDefined();
  expect(
    screen.getByLabelText(/^開始的章/u, { selector: "input" }),
  ).toHaveProperty("value", "3");
});

test("shows the error of a passage beside its field", async () => {
  const addReference = vi.fn(linked.addReference);
  await show({ addReference });

  await press("編輯經文出處");
  await press("新增經文出處");
  expect(await screen.findByText("請選一卷書。")).toBeDefined();
  // An error that hides while the member types moves the page, which closes the list of books.
  fireEvent.input(screen.getByRole("combobox", { name: "書卷" }), {
    target: { value: "以" },
  });
  expect(screen.getByText("請選一卷書。")).toBeDefined();

  await chooseBook("以弗所書");
  type("開始的章", "2");
  type("開始的節", "8");
  type("結束的節", "5");
  await press("新增經文出處");

  const end = screen.getByLabelText(/^結束的節/u, { selector: "input" });
  expect(await screen.findByText("結束不能在開始之前。")).toBeDefined();
  expect(end.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(end);
  expect(addReference).not.toHaveBeenCalled();

  // Before the field loses the focus.
  fireEvent.input(end, { target: { value: "12" } });
  expect(screen.queryByText("結束不能在開始之前。")).toBeNull();
});

test("relates a work of the library, without offering the work itself", async () => {
  let related: readonly RelatedWork[] = [other];
  const relate = vi.fn<Links["relate"]>(() => {
    related = [other, third];
    return ok(third);
  });
  const unrelate = vi.fn<Links["unrelate"]>((_work, id) => {
    related = related.filter((work) => work.id !== id);
    return ok(null);
  });
  await show({ relatedTo: () => ok(related), relate, unrelate });

  await press("編輯相關的作品");
  await press("從曲庫選擇作品");
  const picker = within(
    await screen.findByRole("dialog", { name: "選擇相關的作品" }),
  );
  fireEvent.change(picker.getByRole("searchbox"), {
    target: { value: "work" },
  });
  fireEvent.click(await picker.findByRole("row", { name: "Work 3" }));
  expect(picker.queryByRole("row", { name: "Work 1" })).toBeNull();
  await waitFor(() => expect(relate).toHaveBeenCalledWith("w1", "w3"));
  fireEvent.click(picker.getByRole("button", { name: "完成" }));

  expect(await screen.findByRole("link", { name: "Work 3" })).toBeDefined();
  await press("移除「Work 2」");
  await waitFor(() =>
    expect(screen.queryByRole("link", { name: "Work 2" })).toBeNull(),
  );
  expect(unrelate).toHaveBeenCalledWith("w1", "w2");
});

const foundWork2 = () =>
  ok({
    themes: [],
    people: [],
    items: [
      { work: { id: "w2", title: "Work 2", subtitle: null }, versions: [] },
    ],
    nextCursor: null,
  });

test("filters the search by a theme that the member presses, and focuses the heading", async () => {
  const search = vi.fn<LibraryActions["search"]>(foundWork2);
  await show({}, { search }, "/");
  fireEvent.click(await screen.findByRole("link", { name: "Work 1" }));
  const panel = within(await screen.findByRole("dialog", { name: "Work 1" }));

  fireEvent.click(await panel.findByRole("link", { name: "恩典" }));

  const heading = await screen.findByRole("heading", {
    level: 1,
    name: "搜尋",
  });
  expect(window.location.pathname + window.location.search).toBe(
    `/search?theme=${encodeURIComponent("恩典")}`,
  );
  expect(search).toHaveBeenCalledWith(
    { ...searchFor(""), filters: { ...noFilters, themes: ["恩典"] } },
    null,
  );
  expect(await screen.findByRole("link", { name: "Work 2" })).toBeDefined();
  await waitFor(() => expect(document.activeElement).toBe(heading));
});

test("keeps the works of a theme under the side panel", async () => {
  await show(
    {},
    { search: foundWork2 },
    `/search?theme=${encodeURIComponent("恩典")}`,
  );

  fireEvent.click(await screen.findByRole("link", { name: "Work 2" }));
  await screen.findByRole("dialog", { name: "Work 1" });

  expect(
    screen.getByRole("link", { name: "Work 2", hidden: true }),
  ).toBeDefined();
});

test("lists the theme that a search finds", async () => {
  await show(
    {},
    {
      search: () =>
        ok({ themes: [grace], people: [], items: [], nextCursor: null }),
    },
    `/search?q=${encodeURIComponent("恩典")}`,
  );

  const themes = await section("主題");
  expect(themes.getByRole("link", { name: "恩典" })).toBeDefined();
  expect(screen.queryByText("找不到「恩典」")).toBeNull();
});

test("says that the links need a connection for a work saved on the device", async () => {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  await show(
    {},
    {
      get: failing("unavailable"),
      offline: {
        save: failing("unexpected"),
        works: () => ok([{ work: hymn, versions: [] }]),
        scoreFiles: {
          versions: failing("unexpected"),
          upload: null,
          read: failing("unexpected"),
        },
      },
    },
  );

  expect(await screen.findByText("主題需要連線。")).toBeDefined();
  expect(screen.getByText("經文出處需要連線。")).toBeDefined();
  expect(screen.getByText("相關的作品需要連線。")).toBeDefined();
});
