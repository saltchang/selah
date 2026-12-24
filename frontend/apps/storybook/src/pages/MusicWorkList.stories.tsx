import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen } from "storybook/test";
import MusicWorkList from "web/ui/MusicWorkList";
import { noLinks } from "web/ui/testLinks";
import {
  fails,
  noPeople,
  nothing,
  page,
  succeeds,
  withMemberShell,
} from "./page";

const savedWork = {
  id: "w1",
  title: "示範詩歌一",
  versionCount: 3,
  revision: 1,
};
const works = [
  savedWork,
  {
    id: "w2",
    title: "標題很長的示範詩歌，用來確認窄的畫面會換行而不會超出畫面的寬度",
    versionCount: 1,
    revision: 1,
  },
  { id: "w3", title: "A sample hymn", versionCount: 0, revision: 1 },
];

const deviceScoreFiles = { versions: fails, upload: null, read: fails };

const meta = {
  ...page,
  title: "Pages/MusicWorkList",
  component: MusicWorkList,
  decorators: [withMemberShell("/settings")],
  args: {
    onSearch: nothing,
    library: {
      list: () =>
        Promise.resolve({
          ok: true,
          value: { items: works, nextCursor: "w3" },
        }),
      get: fails,
      search: fails,
      suggest: fails,
      searchFilters: fails,
      create: fails,
      update: fails,
      remove: fails,
      version: { get: fails, create: fails, update: fails, remove: fails },
      links: noLinks,
      people: noPeople,
      role: () => Promise.resolve({ ok: true, value: "editor" }),
      scoreFiles: { versions: fails, upload: fails, read: fails },
      offline: {
        save: succeeds,
        works: () =>
          Promise.resolve({
            ok: true,
            value: [{ work: savedWork, versions: [] }],
          }),
        scoreFiles: deviceScoreFiles,
      },
    },
  },
  play: async () => {
    await screen.findByText("A sample hymn");
    await screen.findByRole("region", { name: /裝置|device/u });
  },
} satisfies Meta<typeof MusicWorkList>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
