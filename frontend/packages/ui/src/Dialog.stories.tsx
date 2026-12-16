import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { Dialog, DialogTrigger, type DialogProps } from "./Dialog";
import { expectFocusedTarget, expectHidden } from "./play";

const meta = {
  component: Dialog,
  args: {
    title: "Invite a member",
    children: [
      <p key="text" className="text-fs-sm text-ink-soft">
        The member gets an email with a link to set a password.
      </p>,
      <div key="actions" className="flex justify-end gap-2">
        <Button variant="ghost" slot="close">
          Cancel
        </Button>
        <Button slot="close">Send</Button>
      </div>,
    ],
  },
  // isOpen opens the story's DialogTrigger, so Esc and the buttons can still close the dialog.
  render: ({ isOpen, ...args }: Readonly<DialogProps>) => (
    <DialogTrigger defaultOpen={isOpen}>
      <Button>Invite</Button>
      <Dialog {...args} />
    </DialogTrigger>
  ),
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Open: Story = { args: { isOpen: true } };
export const OpenDark: Story = { ...Open, ...dark };

export const Keyboard: Story = {
  play: async () => {
    await userEvent.tab();
    await expectFocusedTarget("button", "Invite");
    await userEvent.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", {
      name: "Invite a member",
    });
    await expectHidden("button", "Invite");
    await userEvent.tab();
    await expectFocusedTarget("button", "Cancel");
    await userEvent.tab();
    await expectFocusedTarget("button", "Send");
    await userEvent.tab();
    await expectFocusedTarget("button", "Cancel");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await expectFocusedTarget("button", "Invite");
  },
};
