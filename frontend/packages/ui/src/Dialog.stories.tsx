import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { Dialog, DialogTrigger, type DialogProps } from "./Dialog";
import { PageBar } from "./PageBar";
import { closest, expectMeasures, type Find } from "./storyChecks";
import { dark, expectFocusedTarget, expectHidden } from "./play";
import { text } from "./storyText";

const meta = {
  component: Dialog,
  args: {
    title: text("邀請成員", "Invite a member"),
    children: [
      <p key="text" className="text-fs-sm text-ink-soft">
        {text(
          "成員會收到一封 email，內含設定密碼的連結。",
          "The member gets an email with a link to set a password.",
        )}
      </p>,
      <div key="actions" className="flex justify-end gap-2">
        <Button variant="ghost" slot="close">
          {text("取消", "Cancel")}
        </Button>
        <Button slot="close">{text("送出", "Send")}</Button>
      </div>,
    ],
  },
  // isOpen opens the story's DialogTrigger, so Esc and the buttons can still close the dialog.
  render: ({ isOpen, ...args }: Readonly<DialogProps>) => (
    <DialogTrigger defaultOpen={isOpen}>
      <Button>{text("邀請", "Invite")}</Button>
      <Dialog {...args} />
    </DialogTrigger>
  ),
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = { args: { isOpen: true } };
export const OpenDark: Story = { ...Open, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    await expectFocusedTarget("button", text("邀請", "Invite"));
    await userEvent.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", {
      name: text("邀請成員", "Invite a member"),
    });
    await expectHidden("button", text("邀請", "Invite"));
    await userEvent.tab();
    await expectFocusedTarget("button", text("取消", "Cancel"));
    await userEvent.tab();
    await expectFocusedTarget("button", text("送出", "Send"));
    await userEvent.tab();
    await expectFocusedTarget("button", text("取消", "Cancel"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await expectFocusedTarget("button", text("邀請", "Invite"));
  },
};

// Regression for issue #159: the PageBar stayed above the scrim of an open dialog. Both are in the page's root
// stacking context, so the one higher in the stacking order paints on top. A hit test cannot show it: the open dialog makes
// the rest of the page inert, and the browser's hit test skips inert elements.
export const OverPageBar: Story = {
  render: (args: Readonly<DialogProps>) => (
    <>
      <PageBar back={{ label: text("返回", "Back"), onPress: () => undefined }}>
        <h1>{text("成員", "Members")}</h1>
      </PageBar>
      <DialogTrigger defaultOpen>
        <Button>{text("邀請", "Invite")}</Button>
        <Dialog {...args} />
      </DialogTrigger>
    </>
  ),
  play: async () => {
    const dialog = await screen.findByRole("dialog");
    const overlay = closest(() => dialog, ".selah-dialog-overlay");
    const bar = closest(
      () =>
        screen.getByRole("button", {
          name: text("返回", "Back"),
          hidden: true,
        }),
      ".selah-page-bar",
    );
    const zIndex = (find: Find) => Number(getComputedStyle(find()).zIndex) || 0;
    await expect(zIndex(overlay)).toBeGreaterThan(zIndex(bar));
  },
};

// Issue #159: the prototype's invitation has a label above the title and is 520 px wide.
export const Large: Story = {
  args: {
    isOpen: true,
    title: text("送出邀請", "Send an invitation"),
    eyebrow: text("邀請成員", "Invite a member"),
    size: "lg",
  },
  play: async () => {
    const dialog = await screen.findByRole("dialog", {
      name: text("送出邀請", "Send an invitation"),
    });
    const box = closest(() => dialog, ".selah-dialog-box");
    await waitFor(() => expectMeasures(box, { width: 520, borderRadius: 14 }));
    await expectMeasures(() => dialog, { paddingInline: 28 });
    await expectMeasures(() => screen.getByRole("heading"), {
      fontSize: "fs-xl",
      fontWeight: 500,
      color: "ink",
    });
    await expectMeasures(
      () => screen.getByText(text("邀請成員", "Invite a member")),
      {
        fontSize: 12,
        fontWeight: 500,
        color: "ink-mute",
      },
    );
  },
};
export const LargeDark: Story = { ...Large, ...dark };

// Issue #159: the title of the prototype's new playlist is 28 px.
export const TitleLarge: Story = {
  args: {
    isOpen: true,
    titleSize: "lg",
    eyebrow: text("新增歌單", "New playlist"),
  },
  play: async () => {
    const heading = await screen.findByRole("heading");
    await expectMeasures(() => heading, {
      fontSize: "fs-2xl",
      fontWeight: 500,
    });
  },
};
// Issue #159: the title of the prototype's version report is 19 px.
export const TitleSmall: Story = {
  args: { isOpen: true, titleSize: "sm" },
  play: async () => {
    const heading = await screen.findByRole("heading");
    await expectMeasures(() => heading, { fontSize: "fs-lg", fontWeight: 500 });
  },
};
