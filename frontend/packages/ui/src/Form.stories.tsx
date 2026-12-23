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
import { text } from "./storyText";

const submit = fn();

const meta = {
  component: Form,
  args: {
    action: submit,
    children: [
      <TextField
        key="title"
        name="title"
        label={text("作品名稱", "Name of the work")}
        isRequired
        errorMessage={text("輸入作品名稱", "Type the name of the work")}
      />,
      <NumberField
        key="year"
        name="year"
        label={text("年份", "Year")}
        minValue={1500}
        maxValue={2100}
        errorMessage={text(
          "年份介於 1500 與 2100 之間",
          "The year is between 1500 and 2100",
        )}
      />,
      <Select
        key="key"
        name="key"
        label={text("調性", "Key")}
        isRequired
        errorMessage={text("選一個調性", "Pick a key")}
      >
        <Option id="C">{text("C 大調", "C major")}</Option>
        <Option id="D">{text("D 大調", "D major")}</Option>
      </Select>,
      <CheckboxGroup
        key="roles"
        name="roles"
        label={text("服事角色", "Roles")}
        isRequired
        errorMessage={text("至少選一個角色", "Pick at least one role")}
      >
        <Checkbox value="vocal">{text("主領", "Worship leader")}</Checkbox>
        <Checkbox value="keys">{text("鍵盤", "Keyboard")}</Checkbox>
      </CheckboxGroup>,
      <Button key="submit" type="submit">
        {text("儲存", "Save")}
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
    const save = () =>
      screen.getByRole("button", { name: text("儲存", "Save") });
    await tabTo(save);
    await userEvent.keyboard("{Enter}");
    await expect(submit).not.toHaveBeenCalled();
    const title = () =>
      screen.getByRole("textbox", {
        name: text("作品名稱", "Name of the work"),
      });
    await expect(title()).toHaveFocus();
    await expect(title()).toHaveAccessibleDescription(
      text("輸入作品名稱", "Type the name of the work"),
    );
    await expect(
      screen.getByText(text("選一個調性", "Pick a key")),
    ).toBeVisible();
    await expect(
      screen.getByText(text("至少選一個角色", "Pick at least one role")),
    ).toBeVisible();
    await expect(
      screen.queryByText(
        text("年份介於 1500 與 2100 之間", "The year is between 1500 and 2100"),
      ),
    ).toBeNull();
  },
};
