import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { Dialog, DialogTrigger } from "./Dialog";
import { dark, expectFocusedTarget } from "./play";
import { Sheet, SheetTrigger } from "./Sheet";
import { clearToasts, showToast, ToastRegion } from "./Toast";
import { text } from "./storyText";

const showTwo = () => {
  showToast({ title: text("已複製連結。", "The link is copied.") });
  showToast({
    title: text("已發布版本。", "The version is published."),
    description: text("成員現在可以開啟它。", "Members can open it now."),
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
        onPress={() =>
          showToast({ title: text("已複製連結。", "The link is copied.") })
        }
      >
        {text("複製連結", "Copy the link")}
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
    await expect(message).toHaveTextContent(
      text("已複製連結。", "The link is copied."),
    );
    await expectFocusedTarget("button", text("複製連結", "Copy the link"));
    await userEvent.keyboard("{F6}");
    await expect(screen.getByRole("region")).toHaveFocus();
    await userEvent.tab();
    await expect(screen.getByRole("alertdialog")).toHaveFocus();
    await userEvent.tab();
    await expectFocusedTarget("button", text("關閉", "Close"));
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(message).not.toBeInTheDocument());
    await expectFocusedTarget("button", text("複製連結", "Copy the link"));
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

const expectToastOnTop = async () => {
  await screen.findByRole("dialog");
  showToast({ title: text("尚未儲存修改。", "The changes are not saved.") });
  const message = await screen.findByText(
    text("尚未儲存修改。", "The changes are not saved."),
  );
  const { left, top, width, height } = message.getBoundingClientRect();
  const hit = document.elementFromPoint(left + width / 2, top + height / 2);
  await expect(hit?.closest(".selah-toast-region")).not.toBeNull();
};

// Regression for issue #159: the scrim of an open dialog covered a toast.
export const OverDialog: Story = {
  beforeEach: clearToasts,
  render: () => (
    <>
      <ToastRegion />
      <DialogTrigger defaultOpen>
        <Button>{text("開啟", "Open")}</Button>
        <Dialog title={text("邀請成員", "Invite a member")}>
          {text("成員會收到一封 email。", "The member gets an email.")}
        </Dialog>
      </DialogTrigger>
    </>
  ),
  play: expectToastOnTop,
};

// Regression for issue #159: the scrim of an open sheet covered a toast.
export const OverSheet: Story = {
  beforeEach: clearToasts,
  render: () => (
    <>
      <ToastRegion />
      <SheetTrigger defaultOpen>
        <Button>{text("開啟", "Open")}</Button>
        <Sheet title={text("加入歌單", "Add to a playlist")}>
          {text("選擇歌單。", "Pick the playlist.")}
        </Sheet>
      </SheetTrigger>
    </>
  ),
  play: expectToastOnTop,
};
