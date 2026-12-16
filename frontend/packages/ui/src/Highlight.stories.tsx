import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen } from "storybook/test";
import { Highlight, type HighlightProps } from "./Highlight";

const meta = {
  component: Highlight,
  args: { text: "Amazing grace, how sweet the sound", match: "grace" },
  render: (args: Readonly<HighlightProps>) => (
    <p className="font-sans text-fs-md text-ink-soft">
      <Highlight {...args} />
    </p>
  ),
} satisfies Meta<typeof Highlight>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async () => {
    const hit = screen.getByText("grace");
    const paragraph = hit.closest("p");
    // A screen reader reads the same text as without the marks: no element in the paragraph has a role.
    await expect(paragraph).toHaveTextContent(
      "Amazing grace, how sweet the sound",
    );
    await expect(paragraph?.querySelectorAll("[role], mark")).toHaveLength(0);
    const style = getComputedStyle(hit);
    await expect(Number(style.fontWeight)).toBeGreaterThanOrEqual(600);
    await expect(style.textDecorationLine).toBe("underline");
  },
};
export const Dark: Story = { globals: { theme: "dark" } };

export const EveryMatch: Story = {
  args: { text: "Holy, holy, holy! Lord God Almighty", match: "HOLY" },
};

export const NoMatch: Story = { args: { match: "hymn" } };
