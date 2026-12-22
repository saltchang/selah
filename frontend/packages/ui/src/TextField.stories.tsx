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

const meta = {
  component: TextField,
  args: {
    label: "作品名稱",
    placeholder: "如：奇異恩典",
    description: "成員搜尋時看到的名稱",
  },
} satisfies Meta<typeof TextField>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const SingleLine: Story = {};
export const SingleLineDark: Story = { ...SingleLine, ...dark };

export const Multiline: Story = {
  args: { label: "歌詞", placeholder: undefined, multiline: true },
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
    defaultValue: "奇",
    isInvalid: true,
    errorMessage: "名稱至少要有 2 個字",
  },
};
export const InvalidDark: Story = { ...Invalid, ...dark };

export const Keyboard: Story = {
  play: async () => {
    const input = () => screen.getByRole("textbox");
    await tabTo(input);
    await expectFocusRing(input);
    await expectTarget(input);
    await userEvent.keyboard("奇異恩典");
    await expect(input()).toHaveValue("奇異恩典");
  },
};

const submit = fn();

// Enter that confirms the characters of an input method arrives as a keydown with isComposing and key code 229.
export const EnterWhileComposing: Story = {
  render: (args) => (
    <Form action={submit}>
      <TextField {...args} />
      <Button type="submit">儲存</Button>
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
    await fireEvent.compositionEnd(input(), { data: "奇" });
    await expect(submit).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    await expect(submit).toHaveBeenCalledOnce();
  },
};

// Issue #159: the title of an album or a work in its edit screen is a field with the size of the title.
export const Issue159Title: Story = {
  args: {
    label: "專輯名稱",
    isLabelHidden: true,
    description: undefined,
    defaultValue: "奇異恩典",
    variant: "title",
  },
  play: async () => {
    const input = () => screen.getByRole("textbox", { name: "專輯名稱" });
    await expectMeasures(input, {
      height: 60,
      fontSize: "fs-3xl",
      fontWeight: 500,
      color: "ink",
      borderRadius: 6,
      paddingInline: 14,
    });
    await expectMeasures(() => screen.getByText("專輯名稱"), {
      height: 1,
      width: 1,
    });
  },
};
export const Issue159TitleDark: Story = { ...Issue159Title, ...dark };

// Issue #159: the title of a version is smaller than the title of a work.
export const Issue159TitleSmall: Story = {
  args: { ...Issue159Title.args, label: "版本名稱", variant: "title-small" },
  play: () =>
    expectMeasures(() => screen.getByRole("textbox", { name: "版本名稱" }), {
      height: 54,
      fontSize: "fs-2xl",
      fontWeight: 500,
    }),
};

// Issue #159: a key, a time signature and a year use the monospace font.
export const Issue159Mono: Story = {
  args: { label: "調性", placeholder: "如：G", isMono: true },
  play: async () => {
    const { fontFamily } = getComputedStyle(screen.getByRole("textbox"));
    await expect(fontFamily).toContain("JetBrains Mono");
  },
};

// Issue #159: a multiline field shows all of its text.
export const Issue159Grows: Story = {
  args: {
    label: "歌詞",
    multiline: true,
    defaultValue: ["第一行", "第二行", "第三行", "第四行", "第五行"].join("\n"),
  },
  play: async () => {
    const input = screen.getByRole("textbox");
    await expect(input.scrollHeight).toBeLessThanOrEqual(input.offsetHeight);
    await expect(input.offsetHeight).toBeGreaterThan(96);
  },
};
