import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { SearchField } from "./SearchField";
import {
  type Find,
  closest,
  expectFocusRing,
  expectMeasures,
  expectTarget,
  holdPress,
  hover,
  tabTo,
} from "./storyChecks";

const meta = {
  component: SearchField,
  args: { label: "篩選成員", placeholder: "姓名或 email" },
} satisfies Meta<typeof SearchField>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;
const fieldOf = (find: Find): Find => closest(find, '[role="group"]');

export const Empty: Story = {};
export const EmptyDark: Story = { ...Empty, ...dark };

export const WithValue: Story = { args: { defaultValue: "王小明" } };
export const WithValueDark: Story = { ...WithValue, ...dark };

export const Hover: Story = {
  play: () => hover(() => screen.getByRole("searchbox")),
};

export const Pressed: Story = {
  ...WithValue,
  play: () => holdPress(() => screen.getByRole("button")),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  args: {
    defaultValue: "@",
    isInvalid: true,
    errorMessage: "至少輸入 2 個字",
  },
};
export const InvalidDark: Story = { ...Invalid, ...dark };

// The clear button is not in the tab order; Escape clears the field.
export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const input = () => screen.getByRole("searchbox");
    await tabTo(input);
    await expectFocusRing(fieldOf(input));
    await expectTarget(fieldOf(input));
    await userEvent.keyboard("王");
    await expectTarget(() => screen.getByRole("button"));
    await userEvent.keyboard("{Escape}");
    await expect(input()).toHaveValue("");
  },
};

// The clear button's name comes from React Aria Components in the locale of the Storybook toolbar.
export const TraditionalChinese: Story = {
  tags: ["!dev"],
  ...WithValue,
  globals: { locale: "zh-Hant-TW" },
  play: async () => {
    await expect(
      screen.getByRole("button", { name: "清除搜尋條件" }),
    ).toBeVisible();
  },
};

export const English: Story = {
  tags: ["!dev"],
  args: {
    ...WithValue.args,
    label: "Filter members",
    placeholder: "Name or email",
  },
  globals: { locale: "en" },
  play: async () => {
    await expect(
      screen.getByRole("button", { name: "Clear search" }),
    ).toBeVisible();
  },
};

// Issue #159: a search field above a table shows no label, because its placeholder and its icon name it.
export const HiddenLabel: Story = {
  args: { isLabelHidden: true },
  play: async () => {
    await expect(
      screen.getByRole("searchbox", { name: "篩選成員" }),
    ).toBeVisible();
    await expectMeasures(() => screen.getByText("篩選成員"), {
      height: 1,
      width: 1,
    });
  },
};
