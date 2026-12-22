import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { Checkbox, CheckboxGroup } from "./CheckboxGroup";
import {
  type Find,
  closest,
  expectFocusRing,
  expectMeasures,
  expectTarget,
  holdPress,
  hover,
  tabTo,
  visiblePartOf,
} from "./storyChecks";
import { text } from "./storyText";

const meta = {
  component: CheckboxGroup,
  args: {
    label: text("服事角色", "Roles"),
    defaultValue: ["vocal"],
    children: [
      <Checkbox key="vocal" value="vocal">
        {text("主領", "Worship leader")}
      </Checkbox>,
      <Checkbox key="keys" value="keys">
        {text("鍵盤", "Keyboard")}
      </Checkbox>,
      <Checkbox key="drums" value="drums">
        {text("鼓", "Drums")}
      </Checkbox>,
    ],
  },
} satisfies Meta<typeof CheckboxGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;
// The visible ring of an option is on its box, the span that does not hold the hidden input.
const ringOf = (find: Find): Find => visiblePartOf(closest(find, "label"));

export const Default: Story = {};
export const DefaultDark: Story = { ...Default, ...dark };

export const Hover: Story = {
  play: () => hover(() => screen.getByText(text("鍵盤", "Keyboard"))),
};

export const Pressed: Story = {
  play: () => holdPress(() => screen.getByText(text("鍵盤", "Keyboard"))),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  args: {
    defaultValue: [],
    isInvalid: true,
    errorMessage: text("至少選一個角色", "Pick at least one role"),
  },
};
export const InvalidDark: Story = { ...Invalid, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const keys = () =>
      screen.getByRole("checkbox", { name: text("鍵盤", "Keyboard") });
    await tabTo(keys);
    await expectFocusRing(ringOf(keys));
    await expectTarget(closest(keys, "label"));
    await userEvent.keyboard(" ");
    await expect(keys()).toBeChecked();
  },
};

// Issue #159: horizontal options share a row and wrap when it is full.
export const Horizontal: Story = {
  args: { orientation: "horizontal" },
  play: async () => {
    const group = closest(
      () => screen.getByText(text("主領", "Worship leader")),
      ".selah-checkbox-options",
    );
    await expectMeasures(group, { height: 44, gap: 20 });
  },
};
