import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen } from "storybook/test";
import { AppShell } from "./AppShell";
import { Avatar } from "./Avatar";
import { Button } from "./Button";
import { dark } from "./play";

const meta = {
  component: AppShell,
  parameters: { layout: "fullscreen" },
  args: {
    // @selah/ui does not import Logo of @selah/ui-domain, so the story passes a stand-in.
    logo: <span className="text-fs-lg font-semibold">selah</span>,
    actions: (
      <Button variant="icon" aria-label="開啟使用者選單">
        <Avatar name="恩" />
      </Button>
    ),
    children: (
      <main className="px-5 py-6 text-fs-sm text-ink-soft">畫面的內容。</main>
    ),
  },
} satisfies Meta<typeof AppShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const DefaultDark: Story = { ...Default, ...dark };

export const Offline: Story = {
  args: { offlineMessage: "目前離線。畫面顯示上次同步的資料。" },
  play: async () => {
    await expect(screen.getByRole("status")).toHaveTextContent("目前離線");
  },
};
export const OfflineDark: Story = { ...Offline, ...dark };

export const WithoutTopBar: Story = {
  args: { logo: undefined, actions: undefined },
};
export const WithoutTopBarDark: Story = { ...WithoutTopBar, ...dark };
