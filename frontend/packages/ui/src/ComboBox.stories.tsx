import type { Meta, StoryObj } from "@storybook/react-vite";
import { Music } from "lucide-react";
import {
  expect,
  fireEvent,
  screen,
  userEvent,
  waitFor,
  within,
} from "storybook/test";
import { ComboBox } from "./ComboBox";
import { Highlight } from "./Highlight";
import { Icon } from "./Icon";
import { Option } from "./Option";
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
    await expect(input()).toHaveValue("你真偉大");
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
    await fireEvent.compositionEnd(input(), { data: "你" });
    await expect(input()).toHaveValue("");
    await userEvent.keyboard("{Enter}");
    await expect(input()).toHaveValue("你真偉大");
  },
};

// Issue #159: the search box of the home and search screens.
export const HeroSuggestions: Story = {
  args: {
    ...Hero.args,
    clearLabel: "清除搜尋",
    children: (work: Readonly<Work>) => (
      <Option
        id={work.id}
        textValue={work.name}
        start={<Icon icon={Music} />}
        description="詩歌"
      >
        <Highlight text={work.name} match="恩典" />
      </Option>
    ),
  },
  play: async () => {
    const input = () => screen.getByRole("combobox", { name: "搜尋" });
    await expectMeasures(fieldOf(input), {
      height: 60,
      borderColor: "ink-faint",
      paddingInline: 22,
      gap: 12,
    });
    await expectMeasures(input, { fontSize: "fs-lg" });
    await expectMeasures(() => screen.getByText("搜尋"), {
      height: 1,
      width: 1,
    });
    await expect(screen.queryByRole("button")).toBeNull();

    await userEvent.type(input(), "恩典");
    const list = await screen.findByRole("listbox");
    const popover = () => list.closest(".selah-popover") ?? list;
    await waitFor(() =>
      expect(Math.round(popover().getBoundingClientRect().width)).toBe(
        Math.round(fieldOf(input)().getBoundingClientRect().width),
      ),
    );
    await expectMeasures(firstOption, {
      height: 60,
      gap: 14,
      borderRadius: 14,
    });
    await expect(input()).toHaveAttribute(
      "aria-activedescendant",
      firstOption().id,
    );
    await expectMeasures(
      () => screen.getAllByText("詩歌")[0] ?? firstOption(),
      {
        fontSize: "fs-2xs",
        color: "ink-mute",
      },
    );
  },
};
export const HeroSuggestionsDark: Story = { ...HeroSuggestions, ...dark };

// Issue #159: Enter chooses the first option, and the clear button empties the box and returns the focus to it.
export const HeroClear: Story = {
  tags: ["!dev"],
  args: HeroSuggestions.args,
  play: async () => {
    const input = () => screen.getByRole("combobox");
    await tabTo(input);
    await userEvent.keyboard("恩典");
    await screen.findByRole("listbox");
    await userEvent.keyboard("{Enter}");
    await expect(input()).toHaveValue("奇異恩典");
    const clear = () => screen.getByRole("button", { name: "清除搜尋" });
    await expectTarget(clear);
    await userEvent.tab();
    await expect(clear()).toHaveFocus();
    await expectFocusRing(clear);
    await userEvent.keyboard("{Enter}");
    await expect(input()).toHaveValue("");
    await expect(input()).toHaveFocus();
    await expect(screen.queryByRole("button", { name: "清除搜尋" })).toBeNull();
  },
};
