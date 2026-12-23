import type { Meta, StoryObj } from "@storybook/react-vite";
import { Music, Pencil, Search } from "lucide-react";
import { screen } from "storybook/test";
import { Icon } from "./Icon";
import { dark } from "./play";
import { expectMeasures } from "./storyChecks";
import { text } from "./storyText";

const meta = {
  component: Icon,
  args: { icon: Search },
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Decorative: Story = { tags: ["untranslated"] };

export const Labelled: Story = {
  args: { icon: Music, label: text("音樂作品", "Music work") },
};

export const Dark: Story = {
  args: { icon: Music, label: text("音樂作品", "Music work") },
  globals: { theme: "dark" },
};

// Issue #159: the prototype shows icons of 14, 16 and 20 px, and a gold pencil in its edit buttons.
export const Sizes: Story = {
  tags: ["untranslated"],
  render: () => (
    <div className="flex items-center gap-4 p-2" data-testid="icons">
      <Icon icon={Pencil} size="xsmall" tone="gold" />
      <Icon icon={Pencil} size="small" />
      <Icon icon={Pencil} />
    </div>
  ),
  play: async () => {
    const icon = (index: number) => () =>
      screen.getByTestId("icons").children[index] ?? document.body;
    await expectMeasures(icon(0), { width: 14, height: 14, color: "gold" });
    await expectMeasures(icon(1), { width: 16, height: 16, color: "ink" });
    await expectMeasures(icon(2), { width: 20, height: 20, color: "ink" });
  },
};
export const SizesDark: Story = { tags: ["untranslated"], ...Sizes, ...dark };
