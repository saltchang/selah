import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { Option } from "./Option";
import { Select } from "./Select";
import {
  expectFocusRing,
  expectMeasures,
  expectTarget,
  holdPress,
  hover,
  tabTo,
} from "./storyChecks";

const firstOption = (): Element =>
  within(screen.getByRole("listbox")).getAllByRole("option")[0] ??
  screen.getByRole("listbox");

const meta = {
  component: Select,
  args: {
    label: "調性",
    children: [
      <Option key="c" id="C">
        C 大調
      </Option>,
      <Option key="d" id="D">
        D 大調
      </Option>,
      <Option key="e" id="E">
        E 大調
      </Option>,
    ],
  },
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Default: Story = { args: { defaultValue: "D" } };
export const DefaultDark: Story = { ...Default, ...dark };

export const Hover: Story = {
  play: () => hover(() => screen.getByRole("button")),
};

export const Pressed: Story = {
  play: () => holdPress(() => screen.getByRole("button")),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  args: { isInvalid: true, errorMessage: "選一個調性" },
};
export const InvalidDark: Story = { ...Invalid, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const trigger = () => screen.getByRole("button");
    await tabTo(trigger);
    await expectFocusRing(trigger);
    await expectTarget(trigger);
    await userEvent.keyboard("{ArrowDown}");
    await screen.findByRole("listbox");
    await expectTarget(firstOption);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    // The closing popover keeps its dismiss buttons until it has faded out.
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await expect(trigger()).toHaveTextContent("D 大調");
  },
};

// Without a value, the placeholder comes from React Aria Components in the locale of the Storybook toolbar.
export const TraditionalChinese: Story = {
  tags: ["!dev"],
  globals: { locale: "zh-Hant-TW" },
  play: async () => {
    await expect(screen.getByRole("button")).toHaveTextContent("選取項目");
    await expect(document.documentElement.lang).toBe("zh-Hant-TW");
  },
};

export const English: Story = {
  tags: ["!dev"],
  args: { label: "Key" },
  globals: { locale: "en" },
  play: async () => {
    await expect(screen.getByRole("button")).toHaveTextContent(
      "Select an item",
    );
  },
};

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Open: Story = {
  args: { defaultValue: "D" },
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: /調性/ }));
    await expectMeasures(firstOption, { fontSize: "fs-md" });
  },
};

// Issue #159: a Select in a cell of a table shows no label, because the column names it.
export const HiddenLabel: Story = {
  args: { defaultValue: "D", isLabelHidden: true },
  play: async () => {
    await expect(screen.getByRole("button", { name: /調性/ })).toBeVisible();
    await expectMeasures(
      () => screen.getByText("調性", { selector: ".selah-visually-hidden" }),
      { height: 1, width: 1 },
    );
  },
};
