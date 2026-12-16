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

const works = [
  { id: "amazing-grace", name: "奇異恩典" },
  { id: "how-great", name: "你真偉大" },
  { id: "in-christ-alone", name: "唯獨基督" },
] as const;

type Work = (typeof works)[number];

const firstOption = (): Element =>
  within(screen.getByRole("listbox")).getAllByRole("option")[0] ??
  screen.getByRole("listbox");

const meta = {
  component: ComboBox<Work>,
  args: {
    label: "作品",
    placeholder: "輸入作品名稱",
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

export const Hero: Story = {
  args: { variant: "hero", label: "搜尋", placeholder: "作品、歌詞或經文" },
};
export const HeroDark: Story = { ...Hero, ...dark };

export const Hover: Story = {
  play: () => hover(() => screen.getByRole("combobox")),
};

export const Pressed: Story = {
  play: () => holdPress(() => screen.getByRole("button")),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  args: { isInvalid: true, errorMessage: "選一個曲庫中的作品" },
};
export const InvalidDark: Story = { ...Invalid, ...dark };

export const Keyboard: Story = {
  play: async () => {
    const input = () => screen.getByRole("combobox");
    await tabTo(input);
    await expectFocusRing(fieldOf(input));
    await expectTarget(fieldOf(input));
    await userEvent.keyboard("{ArrowDown}");
    await screen.findByRole("listbox");
    await expectTarget(firstOption);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(input()).toHaveValue("你真偉大");
  },
};

// Enter that confirms the characters of an input method arrives as a keydown with isComposing and key code 229.
export const EnterWhileComposing: Story = {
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
    await fireEvent.compositionEnd(input(), { data: "你" });
    await expect(input()).toHaveValue("");
    await userEvent.keyboard("{Enter}");
    await expect(input()).toHaveValue("你真偉大");
  },
};
