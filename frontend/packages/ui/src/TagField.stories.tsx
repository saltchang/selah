import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import {
  expectFocusRing,
  expectMeasures,
  expectTarget,
  holdPress,
  hover,
  tabTo,
} from "./storyChecks";
import { TagField } from "./TagField";
import { text } from "./storyText";

const onChange = fn();

const meta = {
  component: TagField,
  args: {
    label: text("主題", "Topics"),
    description: text("以逗號或 Enter 分隔", "Separate with a comma or Enter"),
    defaultTags: [text("恩典", "Grace"), text("感恩", "Thanksgiving")],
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
  args: {
    defaultTags: [],
    errorMessage: text("至少加入一個主題", "Add at least one topic"),
  },
  play: () =>
    expect(screen.getByRole("textbox")).toHaveAccessibleDescription(
      text(
        "以逗號或 Enter 分隔 至少加入一個主題",
        "Separate with a comma or Enter Add at least one topic",
      ),
    ),
};
export const InvalidDark: Story = { ...Invalid, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const input = () => screen.getByRole("textbox");
    await tabTo(input);
    await expectFocusRing(input);
    await expectTarget(input);
    await userEvent.keyboard(
      text("{End}聖靈，十字架{Enter}", "{End}Holy Spirit,Cross{Enter}"),
    );
    await expect(onChange).toHaveBeenLastCalledWith([
      text("恩典", "Grace"),
      text("感恩", "Thanksgiving"),
      text("聖靈", "Holy Spirit"),
      text("十字架", "Cross"),
    ]);
    await userEvent.keyboard("{Backspace}");
    await expect(onChange).toHaveBeenLastCalledWith([
      text("恩典", "Grace"),
      text("感恩", "Thanksgiving"),
      text("聖靈", "Holy Spirit"),
    ]);
  },
};

// Issue #159: each tag has a remove button, and a hint follows the last tag.
export const Removable: Story = {
  args: {
    description: undefined,
    isLabelHidden: true,
    placeholder: text("新增主題", "Add a topic"),
    removeLabel: (tag: string) => text(`移除 ${tag}`, `Remove ${tag}`),
  },
  play: async () => {
    const tag = () =>
      screen.getByText(text("恩典", "Grace"), { selector: ".selah-tag" });
    await expectMeasures(tag, { height: 32, borderRadius: 999 });
    await expect(
      getComputedStyle(screen.getByRole("textbox"), "::after").content,
    ).toBe(text('"新增主題"', '"Add a topic"'));
    await expectTarget(() =>
      screen.getByRole("button", { name: text("移除 恩典", "Remove Grace") }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: text("移除 恩典", "Remove Grace") }),
    );
    await expect(onChange).toHaveBeenLastCalledWith([
      text("感恩", "Thanksgiving"),
    ]);
    await expect(
      screen.queryByText(text("恩典", "Grace"), { selector: ".selah-tag" }),
    ).toBeNull();
  },
};
export const RemovableDark: Story = {
  args: Removable.args,
  ...dark,
};
