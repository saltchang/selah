import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen } from "storybook/test";
import { dark } from "./play";
import { Separator } from "./Separator";
import { expectMeasures } from "./storyChecks";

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

export const Line: Story = { args: { variant: "line" } };
export const LineDark: Story = { ...Line, ...dark };

export const Vertical: Story = {
  args: { variant: "line", orientation: "vertical" },
};

export const Ornament: Story = { args: { variant: "ornament" } };
export const OrnamentDark: Story = { ...Ornament, ...dark };

// Regression for issue #159: the ornament was a dot between two lines as light as those of a card.
export const Issue159Ornament: Story = {
  ...Ornament,
  play: async () => {
    const line = await screen.findByRole("separator");
    await expectMeasures(() => line, {
      height: 1,
      backgroundColor: "line-strong",
    });
    const ornament = line.parentElement ?? line;
    await expectMeasures(() => ornament, { gap: 14 });
    const flower = ornament.querySelector("svg") ?? line;
    await expectMeasures(() => flower, { height: 18, color: "ink-faint" });
  },
};
export const Issue159OrnamentDark: Story = { ...Issue159Ornament, ...dark };
