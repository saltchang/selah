import type { Meta, StoryObj } from "@storybook/react-vite";
import { Music, Search } from "lucide-react";
import { Icon } from "./Icon";

const meta = {
  component: Icon,
  args: { icon: Search },
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Decorative: Story = {};

export const Labelled: Story = { args: { icon: Music, label: "Music work" } };

export const Dark: Story = {
  args: { icon: Music, label: "Music work" },
  globals: { theme: "dark" },
};
