import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, fn, screen, userEvent } from "storybook/test";
import { Button } from "./Button";
import { Form } from "./Form";
import {
  expectFocusRing,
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
