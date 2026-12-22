import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { dark, viewport } from "./play";
import { StatCard } from "./StatCard";
import { closest, expectFocusTarget, expectMeasures } from "./storyChecks";
import { text } from "./storyText";

const meta = {
  component: StatCard,
  args: {
    label: text("作品", "Works"),
    value: "248",
    change: text("本月 +6", "+6 this month"),
  },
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

const card = () =>
  screen.getByRole("link", { name: new RegExp(text("作品", "Works"), "u") });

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
  tags: ["!dev"],
  ...Link,
  play: async () => {
    await userEvent.tab();
    await expect(card()).toHaveFocus();
    await expectFocusTarget();
  },
};

// Issue #159: the prototype's value is 28 px, and its change is not gold.
export const Wide: Story = {
  ...viewport(1200),
  play: async () => {
    const value = () => screen.getByText("248");
    await expectMeasures(value, {
      fontSize: 28,
      fontWeight: 500,
      color: "ink",
    });
    await expectMeasures(closest(value, ".selah-card"), {
      paddingInline: 16,
      borderRadius: 6,
    });
    await expectMeasures(
      () => screen.getByText(text("本月 +6", "+6 this month")),
      {
        fontSize: 12,
        color: "ink-mute",
      },
    );
  },
};
export const WideDark: Story = {
  ...Wide,
  globals: { ...Wide.globals, ...dark.globals },
};
// Issue #159: a change that the member should notice is gold.
export const GoldChange: Story = {
  args: { changeTone: "gold" },
  play: async () => {
    await expectMeasures(
      () => screen.getByText(text("本月 +6", "+6 this month")),
      {
        color: "gold-text",
      },
    );
  },
};
