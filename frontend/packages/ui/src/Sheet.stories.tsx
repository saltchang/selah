import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { dark, expectFocusedTarget, expectHidden, viewport } from "./play";
import { Sheet, type SheetProps, SheetTrigger } from "./Sheet";
import { closest, expectMeasures } from "./storyChecks";
import { text } from "./storyText";

const meta = {
  component: Sheet,
  args: {
    title: text("加入歌單", "Add to a playlist"),
    children: [
      <p key="text" className="text-fs-sm text-ink-soft">
        {text(
          "選擇這個版本要加入的歌單。",
          "Pick the playlist for this version.",
        )}
      </p>,
      <Button key="done" slot="close">
        {text("完成", "Done")}
      </Button>,
    ],
  },
  // isOpen opens the story's SheetTrigger, so Esc and the buttons can still close the sheet.
  render: ({ isOpen, ...args }: Readonly<SheetProps>) => (
    <SheetTrigger defaultOpen={isOpen}>
      <Button>{text("加入", "Add")}</Button>
      <Sheet {...args} />
    </SheetTrigger>
  ),
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Bottom: Story = { args: { isOpen: true, position: "bottom" } };
export const BottomDark: Story = { ...Bottom, ...dark };

export const Right: Story = { args: { isOpen: true, position: "right" } };
export const RightDark: Story = { ...Right, ...dark };

export const Panel: Story = {
  args: {
    isOpen: true,
    position: "panel",
    children: (
      <p className="p-6 text-fs-sm text-ink-soft">
        {text(
          "DetailLayout 排出這個面板。",
          "DetailLayout lays out the panel.",
        )}
      </p>
    ),
  },
};
export const PanelDark: Story = { ...Panel, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    const sheet = await screen.findByRole("dialog", {
      name: text("加入歌單", "Add to a playlist"),
    });
    // The sheet hides the rest of the page once it has slid in.
    await waitFor(async () => expectHidden("button", text("加入", "Add")));
    await userEvent.tab();
    await expectFocusedTarget("button", text("完成", "Done"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
    await expectFocusedTarget("button", text("加入", "Add"));
  },
};

// Issue #159: the drawer of the prototype's member menu has no visible title.
const drawer = {
  isOpen: true,
  position: "right",
  title: text("成員選單", "Member menu"),
  isTitleHidden: true,
} as const;
const expectDrawer = async (width: number) => {
  const dialog = await screen.findByRole("dialog", {
    name: text("成員選單", "Member menu"),
  });
  const sheet = closest(() => dialog, ".selah-sheet");
  await expectMeasures(sheet, { width, backgroundColor: "card" });
  await expect(screen.getByRole("heading")).toHaveClass(
    "selah-visually-hidden",
  );
};
// Issue #159: the drawer is 320 px wide below the xl breakpoint.
export const Drawer: Story = {
  ...viewport(1199),
  args: drawer,
  play: () => expectDrawer(320),
};
export const DrawerDark: Story = {
  ...Drawer,
  globals: { ...Drawer.globals, ...dark.globals },
};
// Issue #159: the drawer is 360 px wide from the xl breakpoint.
export const DrawerWide: Story = {
  ...viewport(1200),
  args: drawer,
  play: () => expectDrawer(360),
};
