import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, screen, userEvent, within } from "storybook/test";
import { ComboBox } from "./ComboBox";
import { Option } from "./Option";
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

const works = [
  { id: "amazing-grace", name: text("奇異恩典", "Amazing Grace") },
  { id: "how-great", name: text("你真偉大", "How Great Thou Art") },
  { id: "in-christ-alone", name: text("唯獨基督", "In Christ Alone") },
] as const;

type Work = (typeof works)[number];

const firstOption = (): Element =>
  within(screen.getByRole("listbox")).getAllByRole("option")[0] ??
  screen.getByRole("listbox");

const meta = {
  component: ComboBox<Work>,
  args: {
    label: text("作品", "Work"),
    placeholder: text("輸入作品名稱", "Type the name of a work"),
    items: works,
    children: (work: Readonly<Work>) => (
      <Option id={work.id}>{work.name}</Option>
    ),
  },
} satisfies Meta<typeof ComboBox<Work>>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;
const fieldOf = (find: Find): Find => closest(find, '[role="group"]');

export const Default: Story = {};
export const DefaultDark: Story = { ...Default, ...dark };

export const Hover: Story = {
  play: () => hover(() => screen.getByRole("combobox")),
};

export const Pressed: Story = {
  play: () => holdPress(() => screen.getByRole("button")),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  args: {
    isInvalid: true,
    errorMessage: text("選一個曲庫中的作品", "Pick a work in the library"),
  },
};
export const InvalidDark: Story = { ...Invalid, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const input = () => screen.getByRole("combobox");
    await tabTo(input);
    await expectFocusRing(fieldOf(input));
    await expectTarget(fieldOf(input));
    await userEvent.keyboard("{ArrowDown}");
    await screen.findByRole("listbox");
    await expectTarget(firstOption);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(input()).toHaveValue(text("你真偉大", "How Great Thou Art"));
  },
};

export const Filter: Story = {
  tags: ["!dev"],
  args: { items: undefined, defaultItems: works },
  play: async () => {
    const input = screen.getByRole("combobox");
    await userEvent.type(input, text("偉大", "Great"));
    await screen.findByRole("listbox");
    await expect(screen.getAllByRole("option")).toHaveLength(1);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(input).toHaveValue(text("你真偉大", "How Great Thou Art"));
  },
};

// Enter that confirms the characters of an input method arrives as a keydown with isComposing and key code 229.
export const EnterWhileComposing: Story = {
  tags: ["!dev"],
  play: async () => {
    const input = () => screen.getByRole("combobox");
    await tabTo(input);
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    await fireEvent.compositionStart(input());
    await fireEvent.keyDown(input(), {
      key: "Enter",
      keyCode: 229,
      isComposing: true,
    });
    await fireEvent.compositionEnd(input(), { data: text("你", "How") });
    await expect(input()).toHaveValue("");
    await userEvent.keyboard("{Enter}");
    await expect(input()).toHaveValue(text("你真偉大", "How Great Thou Art"));
  },
};
