import type { Meta, StoryObj } from "@storybook/react-vite";
import { dark } from "./play";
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
export const Dark: Story = dark;

export const EveryMatch: Story = {
  args: { text: "Holy, holy, holy! Lord God Almighty", match: "HOLY" },
  play: async () => {
    await expect(document.querySelectorAll("p span")).toHaveLength(3);
    await expect(screen.getAllByText(/^holy$/iu)).toHaveLength(3);
  },
};

export const SpecialCharacters: Story = {
  args: { text: "Psalm 23 (KJV) and Psalm 23 (NIV)", match: "(kjv)" },
  play: async () => {
    await expect(document.querySelectorAll("p span")).toHaveLength(1);
    await expect(screen.getByText("(KJV)").tagName).toBe("SPAN");
  },
};

export const NoMatch: Story = { args: { match: "hymn" } };
