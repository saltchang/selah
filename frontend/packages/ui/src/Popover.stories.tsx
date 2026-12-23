import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { DialogTrigger } from "./Dialog";
import { dark, expectFocusedTarget } from "./play";
import { Popover, type PopoverProps } from "./Popover";
import { text } from "./storyText";

const meta = {
  component: Popover,
  args: {
    "aria-label": text("調性", "Key"),
    children: [
      <p key="text" className="text-fs-sm text-ink-soft">
        {text("選擇要顯示的調性。", "Pick the keys to show.")}
      </p>,
      <Button key="apply" variant="secondary" slot="close">
        {text("套用", "Apply")}
      </Button>,
    ],
  },
  // isOpen opens the story's DialogTrigger, so Esc can still close the popover.
  render: ({ isOpen, ...args }: Readonly<PopoverProps>) => (
    <DialogTrigger defaultOpen={isOpen}>
      <Button variant="secondary">{text("調性", "Key")}</Button>
      <Popover {...args} />
    </DialogTrigger>
  ),
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = { args: { isOpen: true } };
export const OpenDark: Story = { ...Open, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    const popover = await screen.findByRole("dialog", {
      name: text("調性", "Key"),
    });
    await userEvent.tab();
    await expectFocusedTarget("button", text("套用", "Apply"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(popover).not.toBeInTheDocument());
    await expectFocusedTarget("button", text("調性", "Key"));
  },
};
