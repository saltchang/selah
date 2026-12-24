import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen } from "storybook/test";
import { fails, page } from "./page";
import { failsAs, library, VersionPage, withVersion } from "./versionPage";

const showsPage = () =>
  screen.findByRole("img", { name: /^(第 1 頁|Page 1)$/u });

const versionThat = (
  get: (typeof library)["version"]["get"],
): Partial<typeof library> => ({ version: { ...library.version, get } });

const meta = {
  title: "Pages/VersionService",
  component: VersionPage,
  parameters: page.parameters,
  loaders: page.loaders,
  args: { actions: {}, isPanel: false, screen: "service" },
  play: async () => {
    await showsPage();
  },
} satisfies Meta<typeof VersionPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** The device could not keep the work, so service mode needs a connection. */
export const NotSaved: Story = {
  args: { actions: { offline: { ...library.offline, save: fails } } },
  play: async () => {
    await showsPage();
    await screen.findByText(/無法離線使用|not available offline/u);
  },
};
export const Empty: Story = {
  args: { actions: withVersion({ scoreFiles: [] }) },
  play: async () => {
    await screen.findByText(/^(還沒有樂譜檔。|No score files yet\.)$/u);
  },
};
export const Loading: Story = {
  args: { actions: versionThat(() => new Promise(() => undefined)) },
  play: async () => {
    await screen.findByText(/正在載入版本|Loading the version/u);
  },
};
export const Failed: Story = {
  args: { actions: versionThat(failsAs("unexpected")) },
  play: async () => {
    await screen.findByRole("button", { name: /^(再試一次|Try again)$/u });
  },
};
