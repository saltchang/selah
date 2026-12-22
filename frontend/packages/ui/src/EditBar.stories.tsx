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

const onCancel = fn();
const onDone = fn();

const meta = {
  component: EditBar,
  args: {
    status: "3 項修改尚未儲存",
    cancelLabel: "取消",
    doneLabel: "完成",
    onCancel,
    onDone,
  },
} satisfies Meta<typeof EditBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Default: Story = {};
export const DefaultDark: Story = { ...Default, ...dark };

export const Hover: Story = {
  play: () => hover(() => screen.getByRole("button", { name: "完成" })),
};

export const Pressed: Story = {
  play: () => holdPress(() => screen.getByRole("button", { name: "完成" })),
};

export const DoneDisabled: Story = {
  args: { status: "儲存中", isDoneDisabled: true },
};

export const Keyboard: Story = {
  play: async () => {
    const buttons = ["取消", "完成"].map(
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

const titled = [<b key="title">奇異恩典</b>, " 有 3 項修改尚未儲存"] as const;

// Issue #159: a gold dot comes before the state, and the title in the state has the color of the text.
export const Issue159Status: Story = {
  args: { status: titled },
  play: async () => {
    const status = () => screen.getByRole("status");
    await expectMeasures(() => status().previousElementSibling ?? status(), {
      height: 6,
      width: 6,
      backgroundColor: "gold",
    });
    await expectMeasures(status, { fontSize: "fs-xs", color: "ink-mute" });
    await expectMeasures(() => screen.getByText("奇異恩典"), {
      color: "ink",
      fontWeight: 500,
    });
  },
};
export const Issue159StatusDark: Story = { ...Issue159Status, ...dark };

// Issue #159: at the end of a page, the bar has the padding of the page and no shadow.
export const Issue159Inline: Story = {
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

// Issue #159: a shadow of the dark theme is black.
export const Issue159DarkShadow: Story = {
  play: async () => {
    const status = screen.getByRole("status");
    await expect(
      getComputedStyle(status.parentElement ?? status).boxShadow,
    ).toContain("rgba(0, 0, 0, 0.5)");
  },
  ...dark,
};
