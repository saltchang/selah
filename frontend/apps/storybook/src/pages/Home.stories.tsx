import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen, spyOn } from "storybook/test";
import Home from "web/ui/Home";
import type { LibraryActions } from "web/ui/MusicWorkList";
import { noLinks } from "web/ui/testLinks";
import { noRecentVersions } from "web/ui/testRecentVersions";
import {
  fails,
  never,
  noPeople,
  nothing,
  page,
  succeeds,
  withMemberShell,
} from "./page";

type RecentRead = Awaited<ReturnType<LibraryActions["recentVersions"]["list"]>>;
type RecentVersion = Extract<
  RecentRead,
  { ok: true }
>["value"]["versions"][number];

const savedWork = { id: "w1", title: "示範詩歌一" };
const savedVersion = {
  id: "v101",
  catalogNumber: 101,
  kind: "translation",
  language: "zh-Hant",
  key: "Eb",
} as const;
const versions: readonly RecentVersion[] = [
  { work: savedWork, version: savedVersion },
  {
    work: {
      id: "w2",
      title: "標題很長的示範詩歌，用來確認窄的畫面會換行而不會超出畫面的寬度",
    },
    version: {
      id: "v102",
      catalogNumber: 102,
      kind: "arrangement",
      language: "nan",
      key: "F#m",
    },
  },
  {
    work: { id: "w3", title: "A sample hymn" },
    version: {
      id: "v215",
      catalogNumber: 215,
      kind: "recording",
      language: null,
      key: null,
    },
  },
];

const opened =
  (items: readonly RecentVersion[], isCopy = false) =>
  (): Promise<RecentRead> =>
    Promise.resolve({ ok: true, value: { versions: items, isCopy } });

const library: LibraryActions = {
  list: fails,
  get: fails,
  search: fails,
  suggest: fails,
  searchFilters: fails,
  create: fails,
  update: fails,
  remove: fails,
  version: { get: fails, create: fails, update: fails, remove: fails },
  recentVersions: { ...noRecentVersions, list: opened(versions) },
  links: noLinks,
  people: noPeople,
  role: () => Promise.resolve({ ok: true, value: "editor" }),
  scoreFiles: { versions: fails, upload: fails, read: fails, download: fails },
  offline: {
    save: succeeds,
    works: () => Promise.resolve({ ok: true, value: [] }),
    versions: fails,
  },
};

const listing = (list: LibraryActions["recentVersions"]["list"]) => ({
  library: { ...library, recentVersions: { ...noRecentVersions, list } },
});

const meta = {
  ...page,
  title: "Pages/Home",
  component: Home,
  decorators: [withMemberShell("/settings")],
  args: { library, today: new Date(2026, 0, 1), onSearch: nothing },
  play: async () => {
    await screen.findByRole("link", { name: "A sample hymn" });
  },
} satisfies Meta<typeof Home>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const English: Story = { globals: { locale: "en" } };
export const Loading: Story = {
  args: listing(never),
  play: async () => {
    await screen.findByText(/^(正在載入最近開過的版本…|Loading the versions)/u);
  },
};
export const Empty: Story = {
  args: listing(opened([])),
  play: async () => {
    await screen.findByText(/^(還沒有開過版本|You have not opened)/u);
  },
};
export const LoadError: Story = {
  args: listing(fails),
  play: async () => {
    await screen.findByRole("button", { name: /^(再試一次|Try again)$/u });
  },
};
/** The copy on the device. Only the first version can open without a connection. */
export const Offline: Story = {
  args: {
    library: {
      ...library,
      recentVersions: { ...noRecentVersions, list: opened(versions, true) },
      offline: {
        ...library.offline,
        works: () =>
          Promise.resolve({
            ok: true,
            value: [
              {
                work: savedWork,
                versions: [
                  {
                    ...savedVersion,
                    timeSignature: null,
                    bpm: null,
                    copyright: null,
                    lyrics: [],
                    revision: 1,
                    scoreFiles: [],
                  },
                ],
              },
            ],
          }),
      },
    },
  },
  beforeEach: () => {
    spyOn(navigator, "onLine", "get").mockReturnValue(false);
  },
  play: async () => {
    await screen.findByRole("region", { name: /裝置|device/u });
  },
};
