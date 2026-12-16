import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { DialogTrigger } from "./Dialog";
import { expectFocusedTarget } from "./play";
import { Popover, type PopoverProps } from "./Popover";

const meta = {
  component: Popover,
  args: {
    "aria-label": "Key",
    children: [
      <p key="text" className="text-fs-sm text-ink-soft">
        Pick the keys to show.
      </p>,
      <Button key="apply" variant="secondary" slot="close">
        Apply
      </Button>,
    ],
  },
  // isOpen opens the story's DialogTrigger, so Esc can still close the popover.
  render: ({ isOpen, ...args }: Readonly<PopoverProps>) => (
    <DialogTrigger defaultOpen={isOpen}>
      <Button variant="secondary">Key</Button>
      <Popover {...args} />
    </DialogTrigger>
  ),
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Open: Story = { args: { isOpen: true } };
export const OpenDark: Story = { ...Open, ...dark };

export const Keyboard: Story = {
  play: async () => {
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    const popover = await screen.findByRole("dialog", { name: "Key" });
    await userEvent.tab();
    await expectFocusedTarget("button", "Apply");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(popover).not.toBeInTheDocument());
    await expectFocusedTarget("button", "Key");
  },
};
