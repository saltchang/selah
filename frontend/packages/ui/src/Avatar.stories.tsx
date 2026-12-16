import type { Meta, StoryObj } from "@storybook/react-vite";
import { Avatar } from "./Avatar";

const meta = {
  component: Avatar,
  args: { name: "陳以馨" },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Initial: Story = {};
export const InitialDark: Story = { globals: { theme: "dark" } };

export const Latin: Story = { args: { name: "Grace Lin" } };
