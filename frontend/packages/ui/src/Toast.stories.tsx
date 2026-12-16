import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { expectFocusedTarget } from "./play";
import { clearToasts, showToast, ToastRegion } from "./Toast";

const showTwo = () => {
  showToast({ title: "The link is copied." });
  showToast({
    title: "The version is published.",
    description: "Members can open it now.",
  });
  return clearToasts;
};

const meta = {
  component: ToastRegion,
  beforeEach: showTwo,
} satisfies Meta<typeof ToastRegion>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Open: Story = {};
export const OpenDark: Story = { ...Open, ...dark };

// Screen readers read a toast because its message has the alert role. The toast does not take focus. The meta's
// beforeEach runs first, so the story closes its toasts.
export const Keyboard: Story = {
  beforeEach: clearToasts,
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

// The locale toolbar sets the language of the region's name and the close buttons' names, which React Aria Components
// has built in.
const expectBuiltInText = async (region: string, close: string) => {
  await expect(
    await screen.findByRole("region", { name: region }),
  ).toBeInTheDocument();
  await expect(screen.getAllByRole("button", { name: close })).toHaveLength(2);
};

export const LocaleEnglish: Story = {
  globals: { locale: "en" },
  play: () => expectBuiltInText("2 notifications.", "Close"),
};

export const LocaleChinese: Story = {
  globals: { locale: "zh-Hant-TW" },
  play: () => expectBuiltInText("2 個通知。", "關閉"),
};
