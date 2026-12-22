import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { Dialog, DialogTrigger } from "./Dialog";
import { dark, expectFocusedTarget } from "./play";
import { Sheet, SheetTrigger } from "./Sheet";
import { clearToasts, showToast, ToastRegion } from "./Toast";

const showTwo = () => {
  showToast({ title: "The link is copied." });
  showToast({
    title: "The version is published.",
    description: "Members can open it now.",
  });
  return clearToasts;
};

// The trigger stays in the story's root, because React Aria Components renders the region outside it.
const meta = {
  component: ToastRegion,
  beforeEach: showTwo,
  render: () => (
    <>
      <Button
        variant="secondary"
        onPress={() => showToast({ title: "The link is copied." })}
      >
        Copy the link
      </Button>
      <ToastRegion />
    </>
  ),
} satisfies Meta<typeof ToastRegion>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {};
export const OpenDark: Story = { ...Open, ...dark };

// Screen readers read a toast because its message has the alert role. The toast does not take focus. The meta's
// beforeEach runs first, so the story closes its toasts.
export const Keyboard: Story = {
  tags: ["!dev"],
  beforeEach: clearToasts,
  play: async () => {
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    const message = await screen.findByRole("alert");
    await expect(message).toHaveTextContent("The link is copied.");
    await expectFocusedTarget("button", "Copy the link");
    await userEvent.keyboard("{F6}");
    await expect(screen.getByRole("region")).toHaveFocus();
    await userEvent.tab();
    await expect(screen.getByRole("alertdialog")).toHaveFocus();
    await userEvent.tab();
    await expectFocusedTarget("button", "關閉");
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(message).not.toBeInTheDocument());
    await expectFocusedTarget("button", "Copy the link");
  },
};

const expectBuiltInText = async (region: string, close: string) => {
  await expect(
    await screen.findByRole("region", { name: region }),
  ).toBeInTheDocument();
  await expect(screen.getAllByRole("button", { name: close })).toHaveLength(2);
};

export const LocaleEnglish: Story = {
  tags: ["!dev"],
  globals: { locale: "en" },
  play: () => expectBuiltInText("2 notifications.", "Close"),
};

export const LocaleChinese: Story = {
  tags: ["!dev"],
  globals: { locale: "zh-Hant-TW" },
  play: () => expectBuiltInText("2 個通知。", "關閉"),
};

// Regression for issue #159: the scrim of an open dialog or sheet covered a toast.
const expectToastOnTop = async () => {
  await screen.findByRole("dialog");
  showToast({ title: "The changes are not saved." });
  const message = await screen.findByText("The changes are not saved.");
  const { left, top, width, height } = message.getBoundingClientRect();
  const hit = document.elementFromPoint(left + width / 2, top + height / 2);
  await expect(hit?.closest(".selah-toast-region")).not.toBeNull();
};

export const OverDialog: Story = {
  beforeEach: clearToasts,
  render: () => (
    <>
      <ToastRegion />
      <DialogTrigger defaultOpen>
        <Button>Open</Button>
        <Dialog title="Invite a member">The member gets an email.</Dialog>
      </DialogTrigger>
    </>
  ),
  play: expectToastOnTop,
};

export const OverSheet: Story = {
  beforeEach: clearToasts,
  render: () => (
    <>
      <ToastRegion />
      <SheetTrigger defaultOpen>
        <Button>Open</Button>
        <Sheet title="Add to a playlist">Pick the playlist.</Sheet>
      </SheetTrigger>
    </>
  ),
  play: expectToastOnTop,
};
