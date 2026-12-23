import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { AlertDialog, type AlertDialogProps } from "./AlertDialog";
import { Button } from "./Button";
import { DialogTrigger } from "./Dialog";
import { dark, expectFocusedTarget } from "./play";
import { text } from "./storyText";

const onAction = fn();

const meta = {
  component: AlertDialog,
  args: {
    title: text("放棄修改？", "Discard the changes?"),
    children: text(
      "這個版本的修改尚未儲存。",
      "The changes to this version are not saved.",
    ),
    actionLabel: text("放棄", "Discard"),
    cancelLabel: text("繼續編輯", "Keep editing"),
    onAction,
  },
  // isOpen opens the story's DialogTrigger, so Esc and the buttons can still close the dialog.
  render: ({ isOpen, ...args }: Readonly<AlertDialogProps>) => (
    <DialogTrigger defaultOpen={isOpen}>
      <Button variant="danger">
        {text("放棄修改", "Discard the changes")}
      </Button>
      <AlertDialog {...args} />
    </DialogTrigger>
  ),
} satisfies Meta<typeof AlertDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    isOpen: true,
    title: text("發布這個版本？", "Publish the version?"),
    children: text(
      "發布後，成員就能看到這個版本。",
      "Members can see the version once it is published.",
    ),
    actionLabel: text("發布", "Publish"),
    cancelLabel: text("取消", "Cancel"),
  },
};
export const DefaultDark: Story = { ...Default, ...dark };

export const Danger: Story = { args: { isOpen: true, variant: "danger" } };
export const DangerDark: Story = { ...Danger, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  args: { variant: "danger" },
  play: async () => {
    onAction.mockClear();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    const dialog = await screen.findByRole("alertdialog", {
      name: text("放棄修改？", "Discard the changes?"),
    });
    await waitFor(() => expect(dialog).toHaveFocus());
    await userEvent.tab();
    await expectFocusedTarget("button", text("繼續編輯", "Keep editing"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await expect(onAction).not.toHaveBeenCalled();
    await expectFocusedTarget(
      "button",
      text("放棄修改", "Discard the changes"),
    );
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("alertdialog");
    await userEvent.tab();
    await userEvent.tab();
    await expectFocusedTarget("button", text("放棄", "Discard"));
    await userEvent.keyboard("{Enter}");
    await expect(onAction).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    await expectFocusedTarget(
      "button",
      text("放棄修改", "Discard the changes"),
    );
  },
};
