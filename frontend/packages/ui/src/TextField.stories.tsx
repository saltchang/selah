import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, fn, screen, userEvent } from "storybook/test";
import { Button } from "./Button";
import { Form } from "./Form";
import {
  expectFocusRing,
  expectMeasures,
  expectTarget,
  holdPress,
  hover,
  tabTo,
} from "./storyChecks";
import { TextField } from "./TextField";
import { text } from "./storyText";

const meta = {
  component: TextField,
  args: {
    label: text("作品名稱", "Name of the work"),
    placeholder: text("如：奇異恩典", "For example, Amazing Grace"),
    description: text(
      "成員搜尋時看到的名稱",
      "The name that members see in the search",
    ),
  },
} satisfies Meta<typeof TextField>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const SingleLine: Story = {};
export const SingleLineDark: Story = { ...SingleLine, ...dark };

export const Multiline: Story = {
  args: {
    label: text("歌詞", "Lyrics"),
    placeholder: undefined,
    multiline: true,
  },
};
export const MultilineDark: Story = { ...Multiline, ...dark };

export const Required: Story = { args: { isRequired: true } };

export const Hover: Story = {
  play: () => hover(() => screen.getByRole("textbox")),
};

export const Pressed: Story = {
  play: () => holdPress(() => screen.getByRole("textbox")),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  args: {
    defaultValue: text("奇", "A"),
    isInvalid: true,
    errorMessage: text(
      "名稱至少要有 2 個字",
      "The name has at least 2 characters",
    ),
  },
};
export const InvalidDark: Story = { ...Invalid, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const input = () => screen.getByRole("textbox");
    await tabTo(input);
    await expectFocusRing(input);
    await expectTarget(input);
    await userEvent.keyboard(text("奇異恩典", "Amazing Grace"));
    await expect(input()).toHaveValue(text("奇異恩典", "Amazing Grace"));
  },
};

const submit = fn();

// Enter that confirms the characters of an input method arrives as a keydown with isComposing and key code 229.
export const EnterWhileComposing: Story = {
  tags: ["!dev"],
  render: (args) => (
    <Form action={submit}>
      <TextField {...args} />
      <Button type="submit">{text("儲存", "Save")}</Button>
    </Form>
  ),
  play: async () => {
    submit.mockClear();
    const input = () => screen.getByRole("textbox");
    await tabTo(input);
    await fireEvent.compositionStart(input());
    await fireEvent.keyDown(input(), {
      key: "Enter",
      keyCode: 229,
      isComposing: true,
    });
    await fireEvent.compositionEnd(input(), { data: text("奇", "A") });
    await expect(submit).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    await expect(submit).toHaveBeenCalledOnce();
  },
};

// Issue #159: the title of an album or a work in its edit screen is a field with the size of the title.
export const Title: Story = {
  args: {
    label: text("專輯名稱", "Name of the album"),
    isLabelHidden: true,
    description: undefined,
    defaultValue: text("奇異恩典", "Amazing Grace"),
    variant: "title",
  },
  play: async () => {
    const input = () =>
      screen.getByRole("textbox", {
        name: text("專輯名稱", "Name of the album"),
      });
    await expectMeasures(input, {
      height: 60,
      fontSize: "fs-3xl",
      fontWeight: 500,
      color: "ink",
      borderRadius: 6,
      paddingInline: 14,
    });
    await expectMeasures(
      () => screen.getByText(text("專輯名稱", "Name of the album")),
      {
        height: 1,
        width: 1,
      },
    );
  },
};
export const TitleDark: Story = { ...Title, ...dark };

// Issue #159: the title of a version is smaller than the title of a work.
export const TitleSmall: Story = {
  args: {
    ...Title.args,
    label: text("版本名稱", "Name of the version"),
    variant: "title-small",
  },
  play: () =>
    expectMeasures(
      () =>
        screen.getByRole("textbox", {
          name: text("版本名稱", "Name of the version"),
        }),
      {
        height: 54,
        fontSize: "fs-2xl",
        fontWeight: 500,
      },
    ),
};

// Issue #159: a key, a time signature and a year use the monospace font.
export const Mono: Story = {
  args: {
    label: text("調性", "Key"),
    placeholder: text("如：G", "For example, G"),
    isMono: true,
  },
  play: async () => {
    const { fontFamily } = getComputedStyle(screen.getByRole("textbox"));
    await expect(fontFamily).toContain("JetBrains Mono");
  },
};

// Issue #159: a multiline field shows all of its text.
export const FiveLines: Story = {
  args: {
    label: text("歌詞", "Lyrics"),
    multiline: true,
    defaultValue: [
      text("第一行", "Line 1"),
      text("第二行", "Line 2"),
      text("第三行", "Line 3"),
      text("第四行", "Line 4"),
      text("第五行", "Line 5"),
    ].join("\n"),
  },
  play: async () => {
    const input = screen.getByRole("textbox");
    await expect(input.scrollHeight).toBeLessThanOrEqual(input.offsetHeight);
    await expect(input.offsetHeight).toBeGreaterThan(96);
  },
};
