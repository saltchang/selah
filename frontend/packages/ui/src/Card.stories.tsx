import type { Meta, StoryObj } from "@storybook/react-vite";
import { Card } from "./Card";
import { expectFocusTarget } from "./storyChecks";
import { expect, screen, userEvent } from "storybook/test";

const meta = {
  component: Card,
  args: { children: "Amazing Grace · 3 versions" },
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;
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
  play: async () => {
    await userEvent.tab();
    const card = screen.getByRole("link", {
      name: "Amazing Grace · 3 versions",
    });
    await expect(card).toHaveFocus();
    await expectFocusTarget();
  },
};
