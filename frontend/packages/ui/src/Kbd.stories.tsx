import type { Meta, StoryObj } from "@storybook/react-vite";
import { dark } from "./play";
import { Kbd } from "./Kbd";

const meta = {
  component: Kbd,
  tags: ["untranslated"],
  args: { children: "/" },
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Dark: Story = dark;

export const Word: Story = { args: { children: "Esc" } };
