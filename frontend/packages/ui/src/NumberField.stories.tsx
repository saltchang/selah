import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { NumberField } from "./NumberField";
import {
  type Find,
  closest,
  expectFocusRing,
  expectTarget,
  holdPress,
  hover,
  tabTo,
} from "./storyChecks";
import { text } from "./storyText";

const meta = {
  component: NumberField,
  tags: ["untranslated"],
  args: { label: "BPM", defaultValue: 72, minValue: 20, maxValue: 300 },
} satisfies Meta<typeof NumberField>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;
const fieldOf = (find: Find): Find => closest(find, '[role="group"]');

export const Default: Story = {};
export const DefaultDark: Story = { ...Default, ...dark };

export const Hover: Story = {
  play: () => hover(() => screen.getByRole("textbox")),
};

// Holding a stepper button repeats the step, so the value is fixed to keep the screenshot the same in every run.
export const Pressed: Story = {
  args: { value: 72 },
  play: () =>
    holdPress(
      () => screen.getAllByRole("button")[1] ?? screen.getByRole("textbox"),
    ),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  tags: ["!untranslated"],
  args: {
    isInvalid: true,
    errorMessage: text(
      "BPM 介於 20 與 300 之間",
      "The BPM is between 20 and 300",
    ),
  },
};
export const InvalidDark: Story = {
  tags: ["!untranslated"],
  ...Invalid,
  ...dark,
};

// The minus and plus buttons are not in the tab order; the arrow keys change the value.
export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const input = () => screen.getByRole("textbox");
    await tabTo(input);
    await expectFocusRing(fieldOf(input));
    await expectTarget(fieldOf(input));
    await expectTarget(() =>
      screen.getByRole("button", { name: text("放大 BPM", "Increase BPM") }),
    );
    await expectTarget(() =>
      screen.getByRole("button", { name: text("縮小 BPM", "Decrease BPM") }),
    );
    await userEvent.keyboard("{ArrowUp}{ArrowUp}{ArrowDown}");
    await expect(input()).toHaveValue("73");
  },
};

// The buttons' names come from React Aria Components in the locale of the Storybook toolbar.
export const TraditionalChinese: Story = {
  tags: ["!dev"],
  globals: { locale: "zh-Hant-TW" },
  play: async () => {
    await expect(
      screen.getByRole("button", { name: "放大 BPM" }),
    ).toBeVisible();
    await expect(
      screen.getByRole("button", { name: "縮小 BPM" }),
    ).toBeVisible();
  },
};

export const English: Story = {
  tags: ["!dev"],
  globals: { locale: "en" },
  play: async () => {
    await expect(
      screen.getByRole("button", { name: "Increase BPM" }),
    ).toBeVisible();
    await expect(
      screen.getByRole("button", { name: "Decrease BPM" }),
    ).toBeVisible();
  },
};

// Issue #159: a year has no thousands separator and no minus and plus buttons.
export const Year: Story = {
  tags: ["!untranslated"],
  args: {
    label: text("年份", "Year"),
    defaultValue: 2023,
    minValue: 1000,
    maxValue: 9999,
    formatOptions: { useGrouping: false },
    hidesButtons: true,
  },
  play: async () => {
    const input = screen.getByRole("textbox", { name: text("年份", "Year") });
    await expect(input).toHaveValue("2023");
    await expect(screen.queryByRole("button")).toBeNull();
    await expect(getComputedStyle(input).fontFamily).toContain(
      "JetBrains Mono",
    );
  },
};
