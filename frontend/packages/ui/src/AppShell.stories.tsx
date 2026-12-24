import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, within } from "storybook/test";
import { AppShell } from "./AppShell";
import { Avatar } from "./Avatar";
import { Button } from "./Button";
import { Link } from "./Link";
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

export const ActionsInOneRow: Story = {
  args: {
    actions: (
      <>
        <Link variant="plain" href="#administration">
          {text("管理教會的成員", "Administration")}
        </Link>
        <Link variant="plain" href="#settings">
          {text("個人設定", "Personal settings")}
        </Link>
        <Button variant="ghost">{text("登出", "Sign out")}</Button>
      </>
    ),
  },
  render: (args) => (
    <div className="w-90">
      <AppShell {...args} />
    </div>
  ),
  play: async () => {
    const bar = screen.getByRole("banner");
    await expect(bar.getBoundingClientRect().height).toBe(60);
    for (const link of within(bar).getAllByRole("link"))
      await expect(link.getBoundingClientRect().top).toBeLessThan(60);
  },
};

export const WithoutTopBar: Story = {
  args: { logo: undefined, actions: undefined },
};
export const WithoutTopBarDark: Story = { ...WithoutTopBar, ...dark };
