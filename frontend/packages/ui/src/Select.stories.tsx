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
import { text } from "./storyText";

const firstOption = (): Element =>
  within(screen.getByRole("listbox")).getAllByRole("option")[0] ??
  screen.getByRole("listbox");

const meta = {
  component: Select,
  args: {
    label: text("調性", "Key"),
    children: [
      <Option key="c" id="C">
        {text("C 大調", "C major")}
      </Option>,
      <Option key="d" id="D">
        {text("D 大調", "D major")}
      </Option>,
      <Option key="e" id="E">
        {text("E 大調", "E major")}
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
  args: { isInvalid: true, errorMessage: text("選一個調性", "Pick a key") },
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
    await expect(trigger()).toHaveTextContent(text("D 大調", "D major"));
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
  tags: ["!dev", "untranslated"],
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
    await userEvent.click(
      await screen.findByRole("button", {
        name: new RegExp(text("調性", "Key"), "u"),
      }),
    );
    await expectMeasures(firstOption, { fontSize: "fs-md" });
  },
};

// Issue #159: a Select in a cell of a table shows no label, because the column names it.
export const HiddenLabel: Story = {
  args: { defaultValue: "D", isLabelHidden: true },
  play: async () => {
    await expect(
      screen.getByRole("button", {
        name: new RegExp(text("調性", "Key"), "u"),
      }),
    ).toBeVisible();
    await expectMeasures(
      () =>
        screen.getByText(text("調性", "Key"), {
          selector: ".selah-visually-hidden",
        }),
      { height: 1, width: 1 },
    );
  },
};
