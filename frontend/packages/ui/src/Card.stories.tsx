import type { Meta, StoryObj } from "@storybook/react-vite";
import { Card, type CardProps } from "./Card";
import { dark } from "./play";
import { expectFocusTarget, expectMeasures } from "./storyChecks";
import { expect, screen, userEvent } from "storybook/test";
import { text } from "./storyText";

const meta = {
  component: Card,
  args: {
    children: text("Amazing Grace · 3 個版本", "Amazing Grace · 3 versions"),
  },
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
  tags: ["!dev"],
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
      name: text("Amazing Grace · 3 個版本", "Amazing Grace · 3 versions"),
    });
    await expect(card).toHaveFocus();
    await expectFocusTarget();
  },
};

// Issue #159: rows of the prototype reach the edges of their card, and the cards of a version page have the color of
// the page.
export const FlushPaper: Story = {
  args: {
    padding: "none",
    tone: "paper",
    children: (
      <p className="p-4">
        {text("Amazing Grace · 3 個版本", "Amazing Grace · 3 versions")}
      </p>
    ),
  },
  play: async () => {
    const card = () =>
      screen.getByText(
        text("Amazing Grace · 3 個版本", "Amazing Grace · 3 versions"),
      ).parentElement ?? document.body;
    await expectMeasures(card, {
      paddingInline: 0,
      backgroundColor: "paper",
      borderColor: "line",
      borderRadius: 6,
    });
  },
};
export const FlushPaperDark: Story = {
  ...FlushPaper,
  ...dark,
};
