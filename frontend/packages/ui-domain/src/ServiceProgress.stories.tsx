import type { Meta, StoryObj } from "@storybook/react-vite";
import { dark } from "@selah/ui/play";
import { expect, screen } from "storybook/test";
import { ServiceProgress } from "./ServiceProgress";

const meta = {
  component: ServiceProgress,
  args: {
    "aria-label": "Playlist progress",
    position: 2,
    count: 5,
    valueText: "Song 2 of 5",
  },
  render: (args) => (
    <div className="max-w-md">
      <ServiceProgress {...args} />
    </div>
  ),
} satisfies Meta<typeof ServiceProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async () => {
    await expect(
      screen.getByRole("progressbar", { name: "Playlist progress" }),
    ).toHaveAttribute("aria-valuetext", "Song 2 of 5");
  },
};
export const Dark: Story = { ...Default, ...dark };

export const Last: Story = {
  args: { position: 5, valueText: "Song 5 of 5" },
};
