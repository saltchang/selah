import type { Meta, StoryObj } from "@storybook/react-vite";
import { Card, type CardProps } from "./Card";
import { dark } from "./play";
import { expectFocusTarget } from "./storyChecks";
import { expect, screen, userEvent } from "storybook/test";

const meta = {
  component: Card,
  args: { children: "Amazing Grace · 3 versions" },
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

const pressable = { variant: "pressable", href: "#work" } as const;

export const Static: Story = {};
export const StaticDark: Story = { ...Static, ...dark };

export const Pressable: Story = { args: pressable };
export const PressableDark: Story = { ...Pressable, ...dark };

export const Hovered: Story = {
  args: pressable,
  play: async () => {
    await userEvent.hover(screen.getByRole("link"));
  },
};

export const Pressed: Story = {
  args: pressable,
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: screen.getByRole("link"),
    });
  },
};

export const Disabled: Story = { args: { ...pressable, isDisabled: true } };

export const Keyboard: Story = {
  args: pressable,
  // The padding keeps the focus outline, drawn outside the card, inside the screenshot.
  render: (args: Readonly<CardProps>) => (
    <div className="p-1">
      <Card {...args} />
    </div>
  ),
  play: async () => {
    await userEvent.tab();
    const card = screen.getByRole("link", {
      name: "Amazing Grace · 3 versions",
    });
    await expect(card).toHaveFocus();
    await expectFocusTarget();
  },
};
