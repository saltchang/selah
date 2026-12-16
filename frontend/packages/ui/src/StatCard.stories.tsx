import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { dark } from "./play";
import { StatCard } from "./StatCard";
import { expectFocusTarget } from "./storyChecks";

const meta = {
  component: StatCard,
  args: { label: "Works", value: "248", change: "+6 this month" },
  render: (args) => (
    <div className="max-w-xs p-1">
      <StatCard {...args} />
    </div>
  ),
} satisfies Meta<typeof StatCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Static: Story = {};
export const StaticDark: Story = dark;

export const WithoutChange: Story = { args: { change: undefined } };
export const WithoutChangeDark: Story = { ...WithoutChange, ...dark };

export const Link: Story = { args: { href: "#works" } };
export const LinkDark: Story = { ...Link, ...dark };

const card = () => screen.getByRole("link", { name: /Works/ });

export const Hovered: Story = {
  ...Link,
  play: async () => {
    await userEvent.hover(card());
  },
};

export const Pressed: Story = {
  ...Link,
  play: async () => {
    await userEvent.pointer({ keys: "[MouseLeft>]", target: card() });
  },
};

export const Disabled: Story = { args: { href: "#works", isDisabled: true } };

export const Keyboard: Story = {
  ...Link,
  play: async () => {
    await userEvent.tab();
    await expect(card()).toHaveFocus();
    await expectFocusTarget();
  },
};
