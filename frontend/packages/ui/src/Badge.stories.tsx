import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "./Badge";

const meta = {
  component: Badge,
  args: { children: "12" },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Neutral: Story = { args: { tone: "neutral" } };
export const NeutralDark: Story = { ...Neutral, ...dark };

export const Gold: Story = { args: { tone: "gold", children: "Lyrics" } };
export const GoldDark: Story = { ...Gold, ...dark };

export const Success: Story = { args: { tone: "success", children: "Done" } };
export const SuccessDark: Story = { ...Success, ...dark };

export const Danger: Story = { args: { tone: "danger", children: "Open" } };
export const DangerDark: Story = { ...Danger, ...dark };
