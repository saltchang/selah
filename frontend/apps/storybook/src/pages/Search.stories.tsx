import type { Meta, StoryObj } from "@storybook/react-vite";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import { screen, spyOn } from "storybook/test";
import type { LibraryActions } from "web/ui/MusicWorkList";
import { clientRouter } from "web/ui/routes";
import { fails, membership, noPeople, page, succeeds } from "./page";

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
  },
  {
    id: "v102",
    catalogNumber: 102,
    kind: "arrangement",
    language: "zh-Hant",
    key: "D",
  },
  {
    id: "v215",
    catalogNumber: 215,
    kind: "translation",
    language: "en",
    key: "F#m",
  },
  {
    id: "v216",
    catalogNumber: 216,
    kind: "recording",
    language: null,
    key: null,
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
      value: { people: found, items, nextCursor: null },
    });
const unreachable: LibraryActions["search"] = () =>
  Promise.resolve({ ok: false, error: { kind: "unavailable" } });

const library: Omit<LibraryActions, "search"> = {
  list: fails,
  get: fails,
  create: fails,
  update: fails,
  version: { get: fails, update: fails },
  people: noPeople,
  role: () => Promise.resolve({ ok: true, value: "editor" }),
  scoreFiles: { versions: fails, upload: null, read: fails },
  offline: {
    save: succeeds,
    works: () => Promise.resolve({ ok: true, value: [] }),
    scoreFiles: { versions: fails, upload: null, read: fails },
  },
};

type SearchPageProps = Readonly<{ search: LibraryActions["search"] }>;

/** The client at the URL of a search, with its own frame and routes. */
function SearchPage({ search }: SearchPageProps) {
  const [router] = useState(() =>
    clientRouter({
      library: { ...library, search },
      membership,
      signOut: succeeds,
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
