import { text as inLocale } from "@selah/ui/storyText";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import { screen, spyOn, userEvent } from "storybook/test";
import type { LibraryActions } from "web/ui/MusicWorkList";
import { clientRouter } from "web/ui/routes";
import { noLinks } from "web/ui/testLinks";
import type { SignOutAction } from "web/ui/SignOut";
import {
  fails,
  membership,
  noPeople,
  page,
  passkeys,
  reauthentication,
  succeeds,
  totp,
} from "./page";
import { noRecentVersions } from "web/ui/testRecentVersions";

type Read = Awaited<ReturnType<LibraryActions["search"]>>;
type SearchHit = Extract<Read, { ok: true }>["value"]["items"][number];
type Suggested = Extract<
  Awaited<ReturnType<LibraryActions["suggest"]>>,
  { ok: true }
>["value"];

const text = "示範";
const versions = [
  {
    id: "v101",
    catalogNumber: 101,
    kind: "translation",
    language: "zh-Hant",
    key: "Eb",
    lyricsExcerpt: "清晨的光照進小窗 示範的歌，一起唱…",
  },
  {
    id: "v102",
    catalogNumber: 102,
    kind: "arrangement",
    language: "zh-Hant",
    key: "D",
    lyricsExcerpt: null,
  },
  {
    id: "v215",
    catalogNumber: 215,
    kind: "translation",
    language: "en",
    key: "F#m",
    lyricsExcerpt: null,
  },
  {
    id: "v216",
    catalogNumber: 216,
    kind: "recording",
    language: null,
    key: null,
    lyricsExcerpt: null,
  },
] as const;
const hits: readonly SearchHit[] = [
  {
    work: { id: "w1", title: "示範詩歌一", subtitle: "A Sample Hymn" },
    versions,
  },
  {
    work: {
      id: "w2",
      title: "標題很長的示範詩歌，用來確認窄的畫面會換行而不會超出畫面的寬度",
      subtitle: null,
    },
    versions: versions.slice(0, 1),
  },
  {
    work: { id: "w3", title: "🎵".repeat(200), subtitle: text },
    versions: versions.slice(2, 3),
  },
];

type Person = Readonly<{ id: string; name: string }>;
const people: readonly Person[] = [
  { id: "p1", name: "示範作者一" },
  { id: "p2", name: "Sample Author 示範" },
  {
    id: "p3",
    name: "名稱很長的示範人物，用來確認窄的畫面會換行而不會超出畫面的寬度",
  },
];

const finds =
  (
    items: readonly SearchHit[],
    found: readonly Person[] = [],
  ): LibraryActions["search"] =>
  () =>
    Promise.resolve({
      ok: true,
      value: { themes: [], people: found, items, nextCursor: null },
    });
const unreachable = () =>
  Promise.resolve({
    ok: false as const,
    error: { kind: "unavailable" as const },
  });

type Filters = Extract<
  Awaited<ReturnType<LibraryActions["searchFilters"]>>,
  { ok: true }
>["value"];

const options: Filters = {
  keys: ["C", "D", "Eb", "E", "F", "F#m", "G", "A", "Bb"],
  bpm: { min: 62, max: 138 },
  timeSignatures: ["3/4", "4/4", "6/8"],
  languages: ["zh-Hant", "nan", "en"],
  themes: [
    "恩典",
    "敬拜",
    "名稱很長的主題，用來確認窄的畫面會換行而不會超出畫面的寬度",
  ],
  scoreTypes: ["staff", "numbered", "chord"],
};
const offers = (value: Filters) => () =>
  Promise.resolve({ ok: true as const, value });

/** The works that the page lists without anything to search for. */
const allWorks = [
  { id: "w1", title: "示範詩歌一", versionCount: 3, revision: 1 },
  {
    id: "w2",
    title: "標題很長的示範詩歌，用來確認窄的畫面會換行而不會超出畫面的寬度",
    versionCount: 1,
    revision: 1,
  },
  { id: "w3", title: "A sample hymn", versionCount: 0, revision: 1 },
];

const library: Omit<
  LibraryActions,
  "search" | "suggest" | "searchFilters" | "role"
> = {
  list: () =>
    Promise.resolve({
      ok: true,
      value: { items: allWorks, nextCursor: "w3" },
    }),
  get: fails,
  create: fails,
  update: fails,
  remove: fails,
  version: { get: fails, create: fails, update: fails, remove: fails },
  recentVersions: noRecentVersions,
  links: noLinks,
  people: noPeople,
  scoreFiles: { versions: fails, upload: fails, read: fails, download: fails },
  offline: {
    save: succeeds,
    works: () => Promise.resolve({ ok: true, value: [] }),
    versions: fails,
  },
};

type SearchPageProps = Readonly<{
  search: LibraryActions["search"];
  suggest?: LibraryActions["suggest"];
  searchFilters?: LibraryActions["searchFilters"];
  /** The parameters of the URL. */
  url?: string;
  role?: "administrator" | "editor";
  signOut?: SignOutAction;
}>;

/** The client at the URL of a search, with its own frame and routes. */
function SearchPage({
  search,
  suggest = fails,
  searchFilters = offers(options),
  url = `q=${encodeURIComponent(text)}`,
  role = "editor",
  signOut = succeeds,
}: SearchPageProps) {
  const [router] = useState(() =>
    clientRouter({
      library: {
        ...library,
        search,
        suggest,
        searchFilters,
        role: () => Promise.resolve({ ok: true, value: role }),
      },
      totp,
      passkeys,
      reauthentication,
      membership,
      signOut,
      SignInScreen: () => <></>,
      guest: false,
      web: null,
    }),
  );
  const [history] = useState(() =>
    createMemoryHistory({
      initialEntries: [`/search?${url}`],
    }),
  );
  return <RouterProvider router={router} history={history} />;
}

const meta = {
  title: "Pages/Search",
  component: SearchPage,
  parameters: page.parameters,
  loaders: page.loaders,
  args: { search: finds(hits) },
  play: async () => {
    await screen.findByRole("link", { name: "示範詩歌一" });
  },
} satisfies Meta<typeof SearchPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const showsRetry: Story["play"] = async () => {
  await screen.findByRole("button", { name: /^(再試一次|Try again)$/u });
};

export const Default: Story = {};
/** All the works, without anything to search for. */
export const AllWorks: Story = {
  args: { url: "" },
  play: async () => {
    await screen.findByRole("link", { name: "A sample hymn" });
  },
};
export const People: Story = { args: { search: finds(hits, people) } };
/** The top bar with the most links. Issue #123: it was wider than a page of 320 px in English. */
export const Administrator: Story = {
  args: { role: "administrator" },
  play: async () => {
    await screen.findByRole("link", { name: /^(後台|Administration)$/u });
  },
};
export const AdministratorEnglish: Story = {
  ...Administrator,
  globals: { locale: "en" },
};
/** The top bar with its longest content. */
export const SignOutFailedEnglish: Story = {
  ...AdministratorEnglish,
  args: { role: "administrator", signOut: unreachable },
  play: async () => {
    await screen.findByRole("link", { name: "Administration" });
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await screen.findByRole("alert");
  },
};
export const Loading: Story = {
  args: { search: () => new Promise(() => {}) },
  play: async () => {
    await screen.findByText(/^(搜尋中…|Searching…)$/u);
  },
};
export const Empty: Story = {
  args: { search: finds([]) },
  play: async () => {
    await screen.findByText(/找不到|Nothing found/u);
  },
};
export const LoadError: Story = {
  args: { search: unreachable },
  play: showsRetry,
};
export const Offline: Story = {
  args: { search: unreachable },
  beforeEach: () => {
    spyOn(navigator, "onLine", "get").mockReturnValue(false);
  },
  play: showsRetry,
};

const suggested: Suggested = {
  works: [
    {
      id: "w1",
      title: "示範詩歌一",
      subtitle: "A Sample Hymn",
      catalogNumber: 101,
    },
    {
      id: "w2",
      title: hits[1]?.work.title ?? "",
      subtitle: null,
      catalogNumber: null,
    },
  ],
  people: people.slice(0, 2),
  themes: [{ id: "t1", name: "示範主題" }],
  lyrics: [
    {
      versionId: "v101",
      title: "示範詩歌一",
      catalogNumber: 101,
      language: "zh-Hant",
      excerpt: "清晨的光照進小窗 示範的歌，一起唱…",
    },
  ],
};
const suggests =
  (value: Suggested): LibraryActions["suggest"] =>
  () =>
    Promise.resolve({ ok: true, value });

const searchLabel = inLocale("搜尋曲庫", "Search the library");

/** The client after a member typed in the search box of a page without results. */
const suggesting = (
  suggest: LibraryActions["suggest"],
  shown: Readonly<RegExp>,
): Story => ({
  args: { suggest, url: "" },
  play: async () => {
    await screen.findByRole("heading", { level: 1 });
    const trigger = screen.queryByRole("button", {
      name: new RegExp(searchLabel, "u"),
    });
    if (trigger) await userEvent.click(trigger);
    await userEvent.type(await screen.findByRole("searchbox"), text);
    await screen.findByText(shown);
  },
});

export const Suggestions: Story = suggesting(
  suggests(suggested),
  /^(歌詞|Lyrics)$/u,
);
export const SuggestionsLoading: Story = suggesting(
  () => new Promise(() => {}),
  /^(搜尋中…|Searching…)$/u,
);
export const SuggestionsEmpty: Story = suggesting(
  suggests({ works: [], people: [], themes: [], lyrics: [] }),
  /的建議$|^No suggestions for/u,
);
export const SuggestionsError: Story = suggesting(
  unreachable,
  /^(再試一次|Try again)$/u,
);
export const SuggestionsOffline: Story = {
  args: { url: "" },
  beforeEach: () => {
    spyOn(navigator, "onLine", "get").mockReturnValue(false);
  },
  play: async () => {
    await screen.findByText(
      inLocale("搜尋需要連線。", "Searching needs a connection."),
    );
  },
};

const picked = `q=${encodeURIComponent(text)}&type=work&key=Eb&key=D&bpm=60-90&lang=zh-Hant`;

export const Filtered: Story = { args: { url: picked } };
export const FilteredEnglish: Story = {
  ...Filtered,
  globals: { locale: "en" },
};
/** Filters without a text. The results have no type to pick. */
export const FiltersAlone: Story = { args: { url: "key=Eb&score=chord" } };
/** The works with a theme, each with the buttons of the list of works. */
export const ThemeFiltered: Story = {
  args: {
    search: finds(hits.slice(0, 2)),
    url: `theme=${encodeURIComponent("恩典")}`,
  },
};

const opens =
  (name: Readonly<RegExp>): Story["play"] =>
  async () => {
    await userEvent.click(await screen.findByRole("button", { name }));
    await screen.findByRole("dialog");
  };

export const KeyFilter: Story = {
  args: { url: picked },
  play: opens(/^(調|Key)/u),
};
export const BpmFilter: Story = {
  args: { url: picked },
  play: opens(/^BPM/u),
};
export const NoMatch: Story = {
  args: { search: finds([]), url: picked },
  play: async () => {
    await screen.findByRole("button", {
      name: /^(清除全部條件|Clear all filters)$/u,
    });
  },
};
export const FiltersLoading: Story = {
  args: { searchFilters: () => new Promise(() => {}) },
};
export const FiltersEmpty: Story = {
  args: {
    searchFilters: offers({
      keys: [],
      bpm: null,
      timeSignatures: [],
      languages: [],
      themes: [],
      scoreTypes: [],
    }),
  },
};
export const FiltersError: Story = {
  args: { searchFilters: unreachable },
  play: showsRetry,
};
