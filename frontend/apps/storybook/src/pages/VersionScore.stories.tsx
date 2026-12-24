import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, waitFor } from "storybook/test";
import { fails, page } from "./page";
import {
  failsAs,
  library,
  offlineCopy,
  ok,
  version,
  VersionPage,
  withVersion,
} from "./versionPage";

const showsPage = () =>
  screen.findByRole<HTMLCanvasElement>("img", { name: /^(第 1 頁|Page 1)$/u });

const meta = {
  title: "Pages/VersionScore",
  component: VersionPage,
  parameters: page.parameters,
  loaders: page.loaders,
  args: { actions: {}, isPanel: false, screen: "score" },
  play: async () => {
    await showsPage();
  },
} satisfies Meta<typeof VersionPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Panel: Story = { args: { isPanel: true } };
export const Viewer: Story = {
  args: { actions: { role: () => ok("viewer" as const) } },
};
export const Zoomed: Story = {
  play: async () => {
    const { width } = (await showsPage()).getBoundingClientRect();
    screen.getByRole("slider").focus();
    await userEvent.keyboard("{PageUp}{PageUp}{PageUp}{PageUp}{PageUp}");
    // The page is drawn again for its new size, so it stays sharp.
    await waitFor(async () => {
      const canvas = await showsPage();
      const shown = canvas.getBoundingClientRect().width;
      await expect(shown).toBeGreaterThan(width);
      await expect(canvas.width).toBe(Math.round(shown * devicePixelRatio));
    });
  },
};
export const DownloadOnly: Story = {
  args: {
    actions: withVersion({
      scoreFiles: [
        { id: "f1", scoreType: "staff", format: "musicxml", size: 10 },
        { id: "f2", scoreType: "staff", format: "midi", size: 10 },
      ],
    }),
  },
  play: async () => {
    await screen.findByText(
      /^(閱讀器只顯示 PDF 檔。|The score reader shows only PDF files\.)$/u,
    );
  },
};
export const Empty: Story = {
  args: { actions: withVersion({ scoreFiles: [] }) },
  play: async () => {
    await screen.findByText(/^(還沒有樂譜檔。|No score files yet\.)$/u);
  },
};
/** The copy on the device, with a file that the device does not save. */
export const Offline: Story = {
  args: {
    actions: {
      ...offlineCopy,
      offline: {
        ...library.offline,
        works: () =>
          ok([
            {
              work: { id: "w1", title: "示範詩歌一" },
              versions: [
                {
                  ...version,
                  scoreFiles: [
                    ...version.scoreFiles,
                    {
                      id: "f3",
                      scoreType: "staff",
                      format: "musicxml",
                      size: 10,
                    },
                  ],
                },
              ],
            },
          ]),
      },
    },
  },
  beforeEach: () => {
    spyOn(navigator, "onLine", "get").mockReturnValue(false);
  },
};
export const Loading: Story = {
  args: {
    actions: {
      version: {
        get: () => new Promise(() => undefined),
        create: fails,
        update: fails,
        remove: fails,
      },
    },
  },
  play: async () => {
    await screen.findByText(/正在載入版本|Loading the version/u);
  },
};
export const Failed: Story = {
  args: {
    actions: {
      scoreFiles: { ...library.scoreFiles, read: failsAs("unexpected") },
    },
  },
  play: async () => {
    await screen.findByRole("button", { name: /^(再試一次|Try again)$/u });
  },
};
