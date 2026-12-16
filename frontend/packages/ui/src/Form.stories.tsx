import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import { Button } from "./Button";
import { Checkbox, CheckboxGroup } from "./CheckboxGroup";
import { Form } from "./Form";
import { NumberField } from "./NumberField";
import { Option } from "./Option";
import { Select } from "./Select";
import { tabTo } from "./storyChecks";
import { TextField } from "./TextField";

const submit = fn();

const meta = {
  component: Form,
  args: {
    action: submit,
    children: [
      <TextField
        key="title"
        name="title"
        label="作品名稱"
        isRequired
        errorMessage="輸入作品名稱"
      />,
      <NumberField
        key="year"
        name="year"
        label="年份"
        minValue={1500}
        maxValue={2100}
        errorMessage="年份介於 1500 與 2100 之間"
      />,
      <Select
        key="key"
        name="key"
        label="調性"
        isRequired
        errorMessage="選一個調性"
      >
        <Option id="C">C 大調</Option>
        <Option id="D">D 大調</Option>
      </Select>,
      <CheckboxGroup
        key="roles"
        name="roles"
        label="服事角色"
        isRequired
        errorMessage="至少選一個角色"
      >
        <Checkbox value="vocal">主領</Checkbox>
        <Checkbox value="keys">鍵盤</Checkbox>
      </CheckboxGroup>,
      <Button key="submit" type="submit">
        儲存
      </Button>,
    ],
  },
} satisfies Meta<typeof Form>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const DefaultDark: Story = { globals: { theme: "dark" } };

// A screen reader reads a field's error with the field, because the field's description lists the error message.
export const SubmitWithErrors: Story = {
  play: async () => {
    submit.mockClear();
    const save = () => screen.getByRole("button", { name: "儲存" });
    await tabTo(save);
    await userEvent.keyboard("{Enter}");
    await expect(submit).not.toHaveBeenCalled();
    const title = () => screen.getByRole("textbox", { name: "作品名稱" });
    await expect(title()).toHaveFocus();
    await expect(title()).toHaveAccessibleDescription("輸入作品名稱");
    await expect(screen.getByText("選一個調性")).toBeVisible();
    await expect(screen.getByText("至少選一個角色")).toBeVisible();
    await expect(screen.queryByText("年份介於 1500 與 2100 之間")).toBeNull();
  },
};
