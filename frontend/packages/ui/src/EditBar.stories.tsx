import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import { EditBar } from "./EditBar";
import {
  expectFocusRing,
  expectMeasures,
  expectTarget,
  holdPress,
  hover,
  tabTo,
} from "./storyChecks";
import { text } from "./storyText";

const onCancel = fn();
const onDone = fn();

const meta = {
  component: EditBar,
  args: {
    status: text("3 項修改尚未儲存", "3 changes are not saved"),
    cancelLabel: text("取消", "Cancel"),
    doneLabel: text("完成", "Done"),
    onCancel,
    onDone,
  },
} satisfies Meta<typeof EditBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Default: Story = {};
// Issue #159: a shadow of the dark theme is black.
export const DefaultDark: Story = {
  ...Default,
  ...dark,
  play: async () => {
    const status = screen.getByRole("status");
    await expect(
      getComputedStyle(status.parentElement ?? status).boxShadow,
    ).toContain("rgba(0, 0, 0, 0.5)");
  },
};

export const Hover: Story = {
  play: () =>
    hover(() => screen.getByRole("button", { name: text("完成", "Done") })),
};

export const Pressed: Story = {
  play: () =>
    holdPress(() => screen.getByRole("button", { name: text("完成", "Done") })),
};

export const DoneDisabled: Story = {
  args: { status: text("儲存中", "Saving"), isDoneDisabled: true },
};

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const buttons = [text("取消", "Cancel"), text("完成", "Done")].map(
      (name) => () => screen.getByRole("button", { name }),
    );
    for (const button of buttons) {
      await tabTo(button);
      await expectFocusRing(button);
      await expectTarget(button);
      await userEvent.keyboard("{Enter}");
    }
    await expect(onCancel).toHaveBeenCalledOnce();
    await expect(onDone).toHaveBeenCalledOnce();
  },
};

const titled = [
  <b key="title">{text("奇異恩典", "Amazing Grace")}</b>,
  text(" 有 3 項修改尚未儲存", "has 3 changes that are not saved"),
] as const;

// Issue #159: a gold dot comes before the state, and the title in the state has the color of the text.
export const WithTitle: Story = {
  args: { status: titled },
  play: async () => {
    const status = () => screen.getByRole("status");
    await expectMeasures(() => status().previousElementSibling ?? status(), {
      height: 6,
      width: 6,
      backgroundColor: "gold",
    });
    await expectMeasures(status, { fontSize: "fs-xs", color: "ink-mute" });
    await expectMeasures(
      () => screen.getByText(text("奇異恩典", "Amazing Grace")),
      {
        color: "ink",
        fontWeight: 500,
      },
    );
  },
};
export const WithTitleDark: Story = { ...WithTitle, ...dark };

// Issue #159: at the end of a page, the bar has the padding of the page and no shadow.
export const Inline: Story = {
  args: { variant: "inline" },
  play: async () => {
    const bar = () =>
      screen.getByRole("status").parentElement ?? screen.getByRole("status");
    await expectMeasures(bar, { paddingInline: 32 });
    const { boxShadow, position } = getComputedStyle(bar());
    await expect({ boxShadow, position }).toEqual({
      boxShadow: "none",
      position: "static",
    });
  },
};
