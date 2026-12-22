import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./Button";
import { Dialog, DialogTrigger, type DialogProps } from "./Dialog";
import { PageBar } from "./PageBar";
import { closest, expectMeasures, type Find } from "./storyChecks";
import { dark, expectFocusedTarget, expectHidden } from "./play";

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

// Regression for issue #159: the PageBar stayed above the scrim of an open dialog. Both are in the page's root
// stacking context, so the one higher in the stacking order paints on top. A hit test cannot show it: the open dialog makes
// the rest of the page inert, and the browser's hit test skips inert elements.
export const Issue159ScrimOverPageBar: Story = {
  render: (args: Readonly<DialogProps>) => (
    <>
      <PageBar back={{ label: "Back", onPress: () => undefined }}>
        <h1>Members</h1>
      </PageBar>
      <DialogTrigger defaultOpen>
        <Button>Invite</Button>
        <Dialog {...args} />
      </DialogTrigger>
    </>
  ),
  play: async () => {
    const dialog = await screen.findByRole("dialog");
    const overlay = closest(() => dialog, ".selah-dialog-overlay");
    const bar = closest(
      () => screen.getByRole("button", { name: "Back", hidden: true }),
      ".selah-page-bar",
    );
    const zIndex = (find: Find) => Number(getComputedStyle(find()).zIndex) || 0;
    await expect(zIndex(overlay)).toBeGreaterThan(zIndex(bar));
  },
};

// Issue #159: the prototype's invitation has a label above the title and is 520 px wide.
export const Issue159Large: Story = {
  args: {
    isOpen: true,
    title: "Send an invitation",
    eyebrow: "Invite a member",
    size: "lg",
  },
  play: async () => {
    const dialog = await screen.findByRole("dialog", {
      name: "Send an invitation",
    });
    const box = closest(() => dialog, ".selah-dialog-box");
    await waitFor(() => expectMeasures(box, { width: 520, borderRadius: 14 }));
    await expectMeasures(() => dialog, { paddingInline: 28 });
    await expectMeasures(() => screen.getByRole("heading"), {
      fontSize: "fs-xl",
      fontWeight: 500,
      color: "ink",
    });
    await expectMeasures(() => screen.getByText("Invite a member"), {
      fontSize: 12,
      fontWeight: 500,
      color: "ink-mute",
    });
  },
};
export const Issue159LargeDark: Story = { ...Issue159Large, ...dark };

// Issue #159: the title of the prototype's new playlist is 28 px, and that of its version report is 19 px.
export const Issue159TitleLarge: Story = {
  args: { isOpen: true, titleSize: "lg", eyebrow: "New playlist" },
  play: async () => {
    const heading = await screen.findByRole("heading");
    await expectMeasures(() => heading, {
      fontSize: "fs-2xl",
      fontWeight: 500,
    });
  },
};
export const Issue159TitleSmall: Story = {
  args: { isOpen: true, titleSize: "sm" },
  play: async () => {
    const heading = await screen.findByRole("heading");
    await expectMeasures(() => heading, { fontSize: "fs-lg", fontWeight: 500 });
  },
};
