import type { Meta, StoryObj } from "@storybook/react-vite";
import { Banner } from "./Banner";

const meta = {
  component: Banner,
  args: {
    children:
      "You are editing this work. Members see the changes once you save them.",
  },
} satisfies Meta<typeof Banner>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Info: Story = {};
export const InfoDark: Story = { ...Info, ...dark };

export const Warning: Story = {
  args: {
    tone: "warning",
    children:
      "The interpretation is a suggestion. Check it against the score before you use it.",
  },
};
export const WarningDark: Story = { ...Warning, ...dark };

export const Danger: Story = {
  args: {
    tone: "danger",
    children: "The changes could not be saved. Try again.",
  },
};
export const DangerDark: Story = { ...Danger, ...dark };
