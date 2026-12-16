import type { Meta, StoryObj } from "@storybook/react-vite";
import { Separator } from "./Separator";

const meta = {
  component: Separator,
  render: (args) => (
    <div className="flex h-12 w-80 items-center">
      <Separator {...args} />
    </div>
  ),
} satisfies Meta<typeof Separator>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Line: Story = { args: { variant: "line" } };
export const LineDark: Story = { ...Line, ...dark };

export const Vertical: Story = {
  args: { variant: "line", orientation: "vertical" },
};

export const Ornament: Story = { args: { variant: "ornament" } };
export const OrnamentDark: Story = { ...Ornament, ...dark };
