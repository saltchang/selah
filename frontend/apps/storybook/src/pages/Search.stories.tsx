import { Button } from "@selah/ui/Button";
import { Highlight } from "@selah/ui/Highlight";
import { Music, Quote, Sparkles, User } from "@selah/ui/icons";
import { Option } from "@selah/ui/Option";
import {
  SearchBox,
  SuggestionList,
  Suggestions as SuggestionPanel,
  SuggestionSection,
} from "@selah/ui/SearchBox";
import { StateView } from "@selah/ui/StateView";
import { text as inLocale } from "@selah/ui/storyText";
import { Thumbnail } from "@selah/ui/Thumbnail";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { type ReactElement, useState } from "react";
import { screen, spyOn, userEvent } from "storybook/test";
import type { LibraryActions } from "web/ui/MusicWorkList";
import { clientRouter } from "web/ui/routes";
import { noLinks } from "web/ui/testLinks";
import type { SignOutAction } from "web/ui/SignOut";
import {
  fails,
  membership,
  nothing,
  noPeople,
  page,
  passkeys,
  succeeds,
  totp,
} from "./page";

type Read = Awaited<ReturnType<LibraryActions["search"]>>;
type SearchHit = Extract<Read, { ok: true }>["value"]["items"][number];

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

const library: Omit<LibraryActions, "search" | "role"> = {
  list: fails,
  get: fails,
  create: fails,
  update: fails,
  version: { get: fails, update: fails },
  links: noLinks,
  people: noPeople,
  scoreFiles: { versions: fails, upload: null, read: fails },
  offline: {
    save: succeeds,
    works: () => Promise.resolve({ ok: true, value: [] }),
    scoreFiles: { versions: fails, upload: null, read: fails },
  },
};

type SearchPageProps = Readonly<{
  search: LibraryActions["search"];
  role?: "administrator" | "editor";
  signOut?: SignOutAction;
}>;

/** The client at the URL of a search, with its own frame and routes. */
function SearchPage({
  search,
  role = "editor",
  signOut = succeeds,
}: SearchPageProps) {
  const [router] = useState(() =>
    clientRouter({
      library: {
        ...library,
        search,
        role: () => Promise.resolve({ ok: true, value: role }),
      },
      totp,
      passkeys,
      membership,
      signOut,
      SignInScreen: () => <></>,
      guest: false,
      web: null,
    }),
  );
  const [history] = useState(() =>
    createMemoryHistory({
      initialEntries: [`/search?q=${encodeURIComponent(text)}`],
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

const longTitle = hits[1]?.work.title ?? "";
type SuggestedSection = Readonly<{
  title: string;
  start: Readonly<ReactElement>;
  items: readonly Readonly<{
    id: string;
    label: string;
    description?: string;
  }>[];
}>;
const sections: readonly SuggestedSection[] = [
  {
    title: inLocale("作品", "Works"),
    start: <Thumbnail icon={Music} shape="circle" />,
    items: [
      { id: "w1", label: "示範詩歌一", description: "A Sample Hymn" },
      { id: "w2", label: longTitle },
    ],
  },
  {
    title: inLocale("人物", "People"),
    start: <Thumbnail icon={User} shape="circle" tone="neutral" />,
    items: people.slice(0, 2).map(({ id, name }) => ({ id, label: name })),
  },
  {
    title: inLocale("主題", "Themes"),
    start: <Thumbnail icon={Sparkles} shape="circle" tone="gold" />,
    items: [{ id: "t1", label: "示範主題" }],
  },
  {
    title: inLocale("歌詞", "Lyrics"),
    start: <Thumbnail icon={Quote} shape="circle" />,
    items: [
      {
        id: "v101",
        label: "清晨的光照進小窗 示範的歌，一起唱…",
        description: inLocale(
          "示範詩歌一 · 編號 101",
          "示範詩歌一 · Number 101",
        ),
      },
    ],
  },
];
const suggested = (
  <SuggestionList>
    {sections.map(({ title, start, items }) => (
      <SuggestionSection key={title} title={title}>
        {items.map(({ id, label, description }) => (
          <Option
            key={id}
            id={id}
            href={`#${id}`}
            textValue={label}
            start={start}
            description={description}
          >
            <Highlight text={label} match={text} />
          </Option>
        ))}
      </SuggestionSection>
    ))}
  </SuggestionList>
);

const searchLabel = inLocale("搜尋曲庫", "Search the library");

/** The design of the suggestions with made-up data, before the client loads them. */
const suggesting = (content: Readonly<ReactElement>, shown: string): Story => ({
  decorators: page.decorators,
  render: () => (
    <SearchBox
      label={searchLabel}
      placeholder={inLocale(
        "標題、編號、人物、主題、書卷或歌詞",
        "Title, number, name, theme, book or lyrics",
      )}
      submitLabel={inLocale("搜尋", "Search")}
      backLabel={inLocale("返回", "Back")}
      onSubmit={nothing}
      suggestions={() => (
        <SuggestionPanel
          announcement=""
          hints={[
            { keys: ["↑", "↓"], label: inLocale("移動", "Move") },
            { keys: ["Enter"], label: inLocale("開啟", "Open") },
            { keys: ["Esc"], label: inLocale("關閉", "Close") },
          ]}
        >
          {content}
        </SuggestionPanel>
      )}
    />
  ),
  play: async () => {
    const trigger = screen.queryByRole("button", {
      name: new RegExp(searchLabel, "u"),
    });
    if (trigger) await userEvent.click(trigger);
    await userEvent.type(await screen.findByRole("searchbox"), text);
    await screen.findByText(shown);
  },
});

export const Suggestions: Story = suggesting(
  suggested,
  inLocale("歌詞", "Lyrics"),
);
export const SuggestionsLoading: Story = suggesting(
  <StateView state="loading" title={inLocale("搜尋中…", "Searching…")} />,
  inLocale("搜尋中…", "Searching…"),
);
export const SuggestionsEmpty: Story = suggesting(
  <StateView
    state="empty"
    title={inLocale(`沒有「${text}」的建議`, `No suggestions for “${text}”`)}
    description={inLocale(
      "按「搜尋」搜尋整個曲庫。",
      "Select Search to search the whole library.",
    )}
  />,
  inLocale(`沒有「${text}」的建議`, `No suggestions for “${text}”`),
);
export const SuggestionsError: Story = suggesting(
  <StateView
    state="error"
    title={inLocale("無法載入建議", "The suggestions did not load")}
    action={
      <Button variant="secondary">{inLocale("再試一次", "Try again")}</Button>
    }
  />,
  inLocale("無法載入建議", "The suggestions did not load"),
);
export const SuggestionsOffline: Story = {
  render: () => (
    <SearchBox
      label={searchLabel}
      submitLabel={inLocale("搜尋", "Search")}
      backLabel={inLocale("返回", "Back")}
      isDisabled
      description={inLocale("搜尋需要連線。", "Searching needs a connection.")}
      onSubmit={nothing}
      suggestions={() => <></>}
    />
  ),
  decorators: page.decorators,
  play: async () => {
    await screen.findByText(
      inLocale("搜尋需要連線。", "Searching needs a connection."),
    );
  },
};
