import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { dark, expectFocusedTarget, expectHidden, viewport } from "./play";
import { Sheet, type SheetProps, SheetTrigger } from "./Sheet";
import { closest, expectMeasures } from "./storyChecks";

const meta = {
  component: Sheet,
  args: {
    title: "Add to a playlist",
    children: [
      <p key="text" className="text-fs-sm text-ink-soft">
        Pick the playlist for this version.
      </p>,
      <Button key="done" slot="close">
        Done
      </Button>,
    ],
  },
  // isOpen opens the story's SheetTrigger, so Esc and the buttons can still close the sheet.
  render: ({ isOpen, ...args }: Readonly<SheetProps>) => (
    <SheetTrigger defaultOpen={isOpen}>
      <Button>Add</Button>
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
        DetailLayout lays out the panel.
      </p>
    ),
  },
};
export const PanelDark: Story = { ...Panel, ...dark };

export const Keyboard: Story = {
  play: async () => {
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    const sheet = await screen.findByRole("dialog", {
      name: "Add to a playlist",
    });
    // The sheet hides the rest of the page once it has slid in.
    await waitFor(async () => expectHidden("button", "Add"));
    await userEvent.tab();
    await expectFocusedTarget("button", "Done");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
    await expectFocusedTarget("button", "Add");
  },
};

// Issue #159: the drawer of the prototype's member menu has no visible title. It is 320 px wide, and 360 px from the xl
// breakpoint.
const drawer = {
  isOpen: true,
  position: "right",
  title: "Member menu",
  isTitleHidden: true,
} as const;
const expectDrawer = async (width: number) => {
  const dialog = await screen.findByRole("dialog", { name: "Member menu" });
  const sheet = closest(() => dialog, ".selah-sheet");
  await expectMeasures(sheet, { width, backgroundColor: "card" });
  await expect(screen.getByRole("heading")).toHaveClass(
    "selah-visually-hidden",
  );
};
export const Issue159Drawer: Story = {
  ...viewport(1199),
  args: drawer,
  play: () => expectDrawer(320),
};
export const Issue159DrawerDark: Story = {
  ...Issue159Drawer,
  globals: { ...Issue159Drawer.globals, ...dark.globals },
};
export const Issue159DrawerWide: Story = {
  ...viewport(1200),
  args: drawer,
  play: () => expectDrawer(360),
};
