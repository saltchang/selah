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

const meta = {
  component: CheckboxGroup,
  args: {
    label: "服事角色",
    defaultValue: ["vocal"],
    children: [
      <Checkbox key="vocal" value="vocal">
        主領
      </Checkbox>,
      <Checkbox key="keys" value="keys">
        鍵盤
      </Checkbox>,
      <Checkbox key="drums" value="drums">
        鼓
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
  play: () => hover(() => screen.getByText("鍵盤")),
};

export const Pressed: Story = {
  play: () => holdPress(() => screen.getByText("鍵盤")),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  args: {
    defaultValue: [],
    isInvalid: true,
    errorMessage: "至少選一個角色",
  },
};
export const InvalidDark: Story = { ...Invalid, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const keys = () => screen.getByRole("checkbox", { name: "鍵盤" });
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
      () => screen.getByText("主領"),
      ".selah-checkbox-options",
    );
    await expectMeasures(group, { height: 44, gap: 20 });
  },
};
