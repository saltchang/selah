import type { AppErrorKind } from "@selah/core/application/result";
import type { MusicWork } from "@selah/core/domain/library";
import type { SearchHit } from "@selah/core/domain/search";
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
import type { SearchLibrary } from "./queries";
import { refusedPasskeys } from "./testPasskeys";
import { refusedMembership } from "./testMembership";
import { noLinks } from "./testLinks";
import { noPeople } from "./testPeople";
import { refusedTotp } from "./testTotp";

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });

const hit = (n: number, title = `Work ${n}`): SearchHit => ({
  work: { id: `w${n}`, title, subtitle: null },
  versions: [
    {
      id: `v${n}`,
      catalogNumber: n,
      kind: "translation",
      language: "zh-Hant",
      key: null,
      lyricsExcerpt: null,
    },
    {
      id: `r${n}`,
      catalogNumber: n + 100,
      kind: "recording",
      language: null,
      key: null,
      lyricsExcerpt: null,
    },
  ],
});
const grace: MusicWork = {
  id: "w1",
  title: "奇異恩典",
  versionCount: 2,
  revision: 1,
  subtitle: null,
  year: null,
  background: null,
  interpretation: null,
};
const finds =
  (...items: readonly SearchHit[]): SearchLibrary =>
  () =>
    ok({ themes: [], people: [], items, nextCursor: null });

const show = async (library: Partial<LibraryActions>, path: string) => {
  window.history.replaceState(null, "", path);
  const done = () => ok(null);
  render(
    await webApp({
      library: {
        list: () => ok({ items: [grace], nextCursor: null }),
        search: finds(hit(1, grace.title)),
        get: () => ok(grace),
        create: failing("unexpected"),
        update: failing("unexpected"),
        remove: failing("unexpected"),
        version: {
          get: failing("unexpected"),
          create: failing("unexpected"),
          update: failing("unexpected"),
          remove: failing("unexpected"),
        },
        links: noLinks,
        people: noPeople,
        role: () => ok("editor" as const),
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
      totp: refusedTotp,
      passkeys: refusedPasskeys,
      membership: refusedMembership,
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

const title = (name: string) =>
  screen.findByRole("heading", { level: 1, name });
const box = () =>
  screen.findByRole<HTMLInputElement>("searchbox", { name: "搜尋曲庫" });
const searchFor = async (text: string) => {
  const input = await box();
  fireEvent.change(input, { target: { value: text } });
  fireEvent.submit(input.form!);
};
const press = async (name: string) =>
  fireEvent.click(await screen.findByRole("button", { name }));

// jsdom has no IntersectionObserver. `scrollToEnd` tells the ones that the client made that their element is in view.
let reached: readonly (() => void)[] = [];
class Intersections {
  constructor(
    private readonly report: (
      entries: readonly { readonly isIntersecting: boolean }[],
    ) => void,
  ) {}
  private readonly reach = () => this.report([{ isIntersecting: true }]);
  readonly observe = () => {
    reached = [...reached, this.reach];
  };
  readonly unobserve = () => undefined;
  readonly disconnect = () => {
    reached = reached.filter((reach) => reach !== this.reach);
  };
}
const scrollToEnd = async () => {
  await waitFor(() => expect(reached).not.toHaveLength(0));
  act(() => reached.forEach((reach) => reach()));
};

// The first import of a lazy page can take longer than the 1 second that findBy waits.
beforeAll(() =>
  Promise.all([
    import("./MusicWorkList"),
    import("./SearchResults"),
    import("./MusicWorkDetail"),
  ]),
);
beforeEach(() => {
  reached = [];
  vi.stubGlobal("IntersectionObserver", Intersections);
  return activate("zh-Hant-TW");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("searches from the list, groups the versions by language and marks the text", async () => {
  const search = vi.fn(finds(hit(1, "奇異恩典")));
  await show({ search }, "/");

  await searchFor(" 恩典 ");

  const heading = await title("「恩典」的搜尋結果");
  await waitFor(() => expect(document.activeElement).toBe(heading));
  expect(window.location.search).toBe(`?q=${encodeURIComponent("恩典")}`);
  expect(search).toHaveBeenCalledWith("恩典", null);
  expect(await screen.findByRole("link", { name: "奇異恩典" })).toBeDefined();
  expect(screen.getByText("恩典").className).toBe("selah-highlight");
  const chinese = screen.getByRole("group", { name: /中文/u });
  expect(within(chinese).getByRole("link", { name: "編號 1" })).toBeDefined();
  const unnamed = screen.getByRole("group", { name: "未填寫語言" });
  expect(within(unnamed).getByRole("link", { name: "編號 101" })).toBeDefined();
});

test("shows the lyrics that have the text in the language of the version, with the text marked", async () => {
  const { work, versions } = hit(1);
  const [version] = versions;
  await show(
    {
      search: finds({
        work,
        versions: [{ ...version!, lyricsExcerpt: "…第一句 歌輕輕地唱" }],
      }),
    },
    `/search?q=${encodeURIComponent("第一句　歌")}`,
  );

  const mark = await screen.findByText("第一句 歌");
  expect(mark.className).toBe("selah-highlight");
  expect(mark.closest("[lang]")?.getAttribute("lang")).toBe("zh-Hant");
  expect(mark.closest("li")?.textContent).toContain("歌詞");
});

test("shows the people after the works whose title, subtitle or number matches, and before the works they are credited on", async () => {
  const person = { id: "p1", name: "Choir 12" };
  const titled = hit(1, "Psalm 12");
  const subtitled = {
    ...hit(2),
    work: { id: "w2", title: "Work 2", subtitle: "CHOIR 12" },
  };
  const orderOf = async (text: string, items: readonly SearchHit[]) => {
    await show(
      {
        search: () =>
          ok({ themes: [], people: [person], items, nextCursor: null }),
      },
      `/search?q=${text}`,
    );
    await screen.findByRole("region", { name: "人物" });
    const order = within(screen.getByRole("main"))
      .getAllByRole("link")
      .map((link: Readonly<Pick<Element, "getAttribute">>) =>
        link.getAttribute("href"),
      )
      .filter((href) => !href?.startsWith("/versions/"));
    cleanup();
    return order;
  };

  expect(await orderOf("12", [hit(12), titled, hit(3)])).toEqual([
    "/works/w12",
    "/works/w1",
    "/people/p1",
    "/works/w3",
  ]);
  expect(await orderOf("choir", [subtitled, hit(3)])).toEqual([
    "/works/w2",
    "/people/p1",
    "/works/w3",
  ]);
  expect(await orderOf("12", [titled])).toEqual(["/works/w1", "/people/p1"]);
});

test("links to a person with the searched text marked, and shows only a person without works", async () => {
  const john = { id: "p1", name: "John Newton" };
  const found = {
    themes: [],
    people: [john],
    items: [hit(1)],
    nextCursor: null,
  };
  await show({ search: () => ok(found) }, "/search?q=John");

  const people = await screen.findByRole("region", { name: "人物" });
  const person = within(people).getByRole("link", { name: "John Newton" });
  expect(person.getAttribute("href")).toBe("/people/p1");
  expect(within(person).getByText("John").className).toBe("selah-highlight");
  cleanup();

  await show({ search: () => ok({ ...found, items: [] }) }, "/search?q=John");
  await screen.findByRole("link", { name: "John Newton" });
  expect(screen.queryByText("找不到「John」")).toBeNull();
});

test("opens a search at its URL and reads a number as text", async () => {
  const search = vi.fn(finds(hit(216)));
  await show({ search }, "/search?q=216");

  await title("「216」的搜尋結果");

  expect(search).toHaveBeenCalledWith("216", null);
  expect((await box()).value).toBe("216");
  expect(window.location.search).toBe("?q=216");
});

test("marks the text when the URL has it in decomposed characters", async () => {
  const search = vi.fn(finds(hit(1, "Café")));
  await show({ search }, `/search?q=${encodeURIComponent("Cafe\u0301")}`);

  expect((await screen.findByText("Café")).className).toBe("selah-highlight");
  expect(search).toHaveBeenCalledWith("Café", null);
});

test("shows only the search box without a text, and does not search for spaces", async () => {
  const search = vi.fn(finds());
  await show({ search }, "/search?other=1");

  await title("搜尋");
  await searchFor("   ");

  expect(search).not.toHaveBeenCalled();
});

test("loads the next page once the member scrolls to the end", async () => {
  const search = vi.fn<SearchLibrary>((_text, cursor) =>
    cursor === null
      ? ok({ themes: [], people: [], items: [hit(1)], nextCursor: "c2" })
      : ok({ themes: [], people: [], items: [hit(2)], nextCursor: null }),
  );
  await show({ search }, "/search?q=work");
  await screen.findByRole("link", { name: "Work 1" });
  expect(search).toHaveBeenCalledTimes(1);

  await scrollToEnd();

  expect(await screen.findByRole("link", { name: "Work 2" })).toBeDefined();
  expect(screen.getByRole("link", { name: "Work 1" })).toBeDefined();
  expect(search).toHaveBeenLastCalledWith("work", "c2");
  expect(reached).toHaveLength(0);
});

test("keeps the results when the next page fails, and tries that page again", async () => {
  const search = vi
    .fn<SearchLibrary>()
    .mockReturnValueOnce(
      ok({ themes: [], people: [], items: [hit(1)], nextCursor: "c2" }),
    )
    .mockImplementationOnce(failing("unavailable"))
    .mockReturnValueOnce(
      ok({ themes: [], people: [], items: [hit(2)], nextCursor: null }),
    );
  await show({ search }, "/search?q=work");
  await scrollToEnd();

  await press("再試一次");

  expect(await screen.findByRole("link", { name: "Work 2" })).toBeDefined();
  expect(screen.getByRole("link", { name: "Work 1" })).toBeDefined();
});

test("shows that it searches, that it finds nothing, and why it fails", async () => {
  const search = vi
    .fn<SearchLibrary>()
    .mockImplementationOnce(failing("unavailable"))
    .mockReturnValueOnce(
      ok({ themes: [], people: [], items: [], nextCursor: null }),
    );
  await show({ search }, "/search?q=none");

  expect(await screen.findByText(/無法連上 selah/u)).toBeDefined();
  await press("再試一次");
  expect(await screen.findByText("找不到「none」")).toBeDefined();

  cleanup();
  await show({ search: () => new Promise(() => {}) }, "/search?q=none");
  expect(await screen.findByText("搜尋中…")).toBeDefined();
});

test("turns the search off without a connection", async () => {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  await show({}, "/");

  expect((await box()).disabled).toBe(true);
  expect(screen.getByText("搜尋需要連線。")).toBeDefined();
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "搜尋" }).disabled,
  ).toBe(true);
});

test("keeps the results under the side panel of a work, and closes back to them", async () => {
  await show({}, `/search?q=${encodeURIComponent("恩典")}`);
  const results = await title("「恩典」的搜尋結果");

  fireEvent.click(await screen.findByRole("link", { name: "奇異恩典" }));
  await screen.findByRole("dialog", { name: "奇異恩典" });
  expect(window.location.pathname).toBe("/works/w1");
  expect(results.isConnected).toBe(true);

  await press("關閉");
  await waitFor(() => expect(window.location.pathname).toBe("/search"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(results.isConnected).toBe(true);
});

test("searches again after an editor changed a work in the side panel", async () => {
  const search = vi.fn(finds(hit(1, "奇異恩典")));
  const update = () => ok({ ...grace, title: "新的標題", revision: 2 });
  await show({ search, update }, `/search?q=${encodeURIComponent("恩典")}`);
  fireEvent.click(await screen.findByRole("link", { name: "奇異恩典" }));
  const panel = await screen.findByRole("dialog", { name: "奇異恩典" });
  fireEvent.click(await within(panel).findByRole("button", { name: "編輯" }));
  fireEvent.change(await within(panel).findByLabelText(/^標題/u), {
    target: { value: "新的標題" },
  });
  expect(search).toHaveBeenCalledTimes(1);

  await press("儲存");

  await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
});
