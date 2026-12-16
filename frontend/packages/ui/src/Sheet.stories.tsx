import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { dark, expectFocusedTarget, expectHidden } from "./play";
import { Sheet, type SheetProps, SheetTrigger } from "./Sheet";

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
    // The sheet returns focus after its slide-out ends.
    await waitFor(async () => expectFocusedTarget("button", "Add"));
  },
};
