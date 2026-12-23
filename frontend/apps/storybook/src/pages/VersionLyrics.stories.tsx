import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, userEvent, within } from "storybook/test";
import { fails, page } from "./page";
import {
  failsAs,
  offlineCopy,
  VersionPage,
  withVersion,
  work,
} from "./versionPage";

const meta = {
  title: "Pages/VersionLyrics",
  component: VersionPage,
  parameters: page.parameters,
  loaders: page.loaders,
  args: { actions: {}, isPanel: false, screen: "lyrics" },
  play: async () => {
    await screen.findByRole("heading", { level: 1, name: work.title });
  },
} satisfies Meta<typeof VersionPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Panel: Story = { args: { isPanel: true } };
/** Every kind of section, and more labels than a phone is wide. */
export const ManySections: Story = {
  args: {
    actions: withVersion({
      lyrics: (["intro", "verse", "chorus", "bridge", "tag"] as const).flatMap(
        (kind) =>
          [1, 2].map((n) => ({
            kind,
            label: `${kind} ${n}`,
            text: "示範的歌，一起唱\n\n示範的歌，一起唱",
          })),
      ),
    }),
  },
};
export const AtSection: Story = {
  ...ManySections,
  play: async () => {
    const sections = await screen.findByRole("navigation", {
      name: /^(段落|Sections)$/u,
    });
    await userEvent.click(
      within(sections).getByRole("link", { name: "bridge 1" }),
    );
    const bridge = screen.getByRole("group", { name: /^bridge 1/u });
    await expect(bridge).toHaveFocus();
    // The sticky bars above do not cover the section.
    await expect(bridge.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      sections.getBoundingClientRect().bottom,
    );
  },
};
export const Empty: Story = {
  args: { actions: withVersion({ lyrics: [] }) },
  play: async () => {
    await screen.findByText(/^(還沒有歌詞。|No Lyrics yet\.)$/u);
  },
};
/** The copy on the device. */
export const Offline: Story = {
  args: { actions: offlineCopy },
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
      version: {
        get: failsAs("unexpected"),
        create: fails,
        update: fails,
        remove: fails,
      },
    },
  },
  play: async () => {
    await screen.findByRole("button", { name: /^(再試一次|Try again)$/u });
  },
};
