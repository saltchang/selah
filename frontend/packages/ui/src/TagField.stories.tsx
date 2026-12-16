import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import {
  expectFocusRing,
  expectTarget,
  holdPress,
  hover,
  tabTo,
} from "./storyChecks";
import { TagField } from "./TagField";

const onChange = fn();

const meta = {
  component: TagField,
  args: {
    label: "主題",
    description: "以逗號或 Enter 分隔",
    defaultTags: ["恩典", "感恩"],
    onChange,
  },
} satisfies Meta<typeof TagField>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Default: Story = {};
export const DefaultDark: Story = { ...Default, ...dark };

export const Empty: Story = { args: { defaultTags: [] } };

export const Hover: Story = {
  play: () => hover(() => screen.getByRole("textbox")),
};

export const Pressed: Story = {
  play: () => holdPress(() => screen.getByRole("textbox")),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  args: { defaultTags: [], errorMessage: "至少加入一個主題" },
  play: () =>
    expect(screen.getByRole("textbox")).toHaveAccessibleDescription(
      "以逗號或 Enter 分隔 至少加入一個主題",
    ),
};
export const InvalidDark: Story = { ...Invalid, ...dark };

export const Keyboard: Story = {
  play: async () => {
    const input = () => screen.getByRole("textbox");
    await tabTo(input);
    await expectFocusRing(input);
    await expectTarget(input);
    await userEvent.keyboard("{End}聖靈，十字架{Enter}");
    await expect(onChange).toHaveBeenLastCalledWith([
      "恩典",
      "感恩",
      "聖靈",
      "十字架",
    ]);
    await userEvent.keyboard("{Backspace}");
    await expect(onChange).toHaveBeenLastCalledWith(["恩典", "感恩", "聖靈"]);
  },
};
