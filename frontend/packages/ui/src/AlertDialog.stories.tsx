import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { AlertDialog, type AlertDialogProps } from "./AlertDialog";
import { Button } from "./Button";
import { DialogTrigger } from "./Dialog";
import { expectFocusedTarget } from "./play";

const onAction = fn();

const meta = {
  component: AlertDialog,
  args: {
    title: "Discard the changes?",
    children: "The changes to this version are not saved.",
    actionLabel: "Discard",
    cancelLabel: "Keep editing",
    onAction,
  },
  // isOpen opens the story's DialogTrigger, so Esc and the buttons can still close the dialog.
  render: ({ isOpen, ...args }: Readonly<AlertDialogProps>) => (
    <DialogTrigger defaultOpen={isOpen}>
      <Button variant="danger">Discard the changes</Button>
      <AlertDialog {...args} />
    </DialogTrigger>
  ),
} satisfies Meta<typeof AlertDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Default: Story = {
  args: {
    isOpen: true,
    title: "Publish the version?",
    children: "Members can see the version once it is published.",
    actionLabel: "Publish",
    cancelLabel: "Cancel",
  },
};
export const DefaultDark: Story = { ...Default, ...dark };

export const Danger: Story = { args: { isOpen: true, variant: "danger" } };
export const DangerDark: Story = { ...Danger, ...dark };

export const Keyboard: Story = {
  args: { variant: "danger" },
  play: async () => {
    onAction.mockClear();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    const dialog = await screen.findByRole("alertdialog", {
      name: "Discard the changes?",
    });
    await expect(dialog).toHaveFocus();
    await userEvent.tab();
    await expectFocusedTarget("button", "Keep editing");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await expect(onAction).not.toHaveBeenCalled();
    await expectFocusedTarget("button", "Discard the changes");
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("alertdialog");
    await userEvent.tab();
    await userEvent.tab();
    await expectFocusedTarget("button", "Discard");
    await userEvent.keyboard("{Enter}");
    await expect(onAction).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    await expectFocusedTarget("button", "Discard the changes");
  },
};
