import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import { EditBar } from "./EditBar";
import {
  expectFocusRing,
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
