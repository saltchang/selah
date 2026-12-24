import type { Meta, StoryObj } from "@storybook/react-vite";
import { lazy } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { DeferredSelect } from "./DeferredSelect";
import { Option } from "./Option";
import { Select } from "./Select";
import { expectFocusRing, expectTarget, tabTo } from "./storyChecks";
import { text } from "./storyText";

const KeySelect = lazy(() =>
  Promise.resolve({
    default: () => (
      <Select label={text("調性", "Key")} defaultValue="C" opensOnMount>
        <Option id="C">{text("C 大調", "C major")}</Option>
        <Option id="D">{text("D 大調", "D major")}</Option>
      </Select>
    ),
  }),
);

const meta = {
  component: DeferredSelect,
  args: {
    label: text("調性", "Key"),
    value: text("C 大調", "C major"),
    children: <KeySelect />,
  },
} satisfies Meta<typeof DeferredSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const DefaultDark: Story = { globals: { theme: "dark" } };

const trigger = () => screen.getByRole("button");

const expectClosedWithFocus = async () => {
  // The closing popover keeps its dismiss buttons until it has faded out.
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  await waitFor(() => expect(trigger()).toHaveFocus());
};

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await tabTo(trigger);
    await expectFocusRing(trigger);
    await expectTarget(trigger);
    await userEvent.keyboard("{ArrowDown}");
    await screen.findByRole("listbox");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expectClosedWithFocus();
    await expect(trigger()).toHaveTextContent(text("D 大調", "D major"));
  },
};

export const EscapeKeepsTheValue: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.click(trigger());
    await screen.findByRole("listbox");
    await userEvent.keyboard("{Escape}");
    await expectClosedWithFocus();
    await expect(trigger()).toHaveTextContent(text("C 大調", "C major"));
  },
};
