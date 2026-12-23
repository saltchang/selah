import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen } from "storybook/test";
import { AppShell } from "./AppShell";
import { Avatar } from "./Avatar";
import { Button } from "./Button";
import { dark } from "./play";
import { text } from "./storyText";

const meta = {
  component: AppShell,
  parameters: { layout: "fullscreen" },
  args: {
    // @selah/ui does not import Logo of @selah/ui-domain, so the story passes a stand-in.
    logo: <span className="text-fs-lg font-semibold">selah</span>,
    actions: (
      <Button
        variant="icon"
        aria-label={text("開啟使用者選單", "Open the user menu")}
      >
        <Avatar name={text("恩", "G")} />
      </Button>
    ),
    children: (
      <main className="px-5 py-6 text-fs-sm text-ink-soft">
        {text("畫面的內容。", "The content of the screen.")}
      </main>
    ),
  },
} satisfies Meta<typeof AppShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const DefaultDark: Story = { ...Default, ...dark };

export const Offline: Story = {
  args: {
    offlineMessage: text(
      "目前離線。畫面顯示上次同步的資料。",
      "You are offline. The screen shows the data of the last sync.",
    ),
  },
  play: async () => {
    await expect(screen.getByRole("status")).toHaveTextContent(
      text("目前離線", "You are offline"),
    );
  },
};
export const OfflineDark: Story = { ...Offline, ...dark };

export const WithoutTopBar: Story = {
  args: { logo: undefined, actions: undefined },
};
export const WithoutTopBarDark: Story = { ...WithoutTopBar, ...dark };
