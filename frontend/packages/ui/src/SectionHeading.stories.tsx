import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen } from "storybook/test";
import { dark } from "./play";
import { SectionHeading } from "./SectionHeading";
import { expectMeasures } from "./storyChecks";
import { text } from "./storyText";

const meta = {
  component: SectionHeading,
  args: {
    title: text("最近開啟", "Recently opened"),
    eyebrow: text("曲庫", "Library"),
  },
} satisfies Meta<typeof SectionHeading>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithEyebrow: Story = {};
export const WithEyebrowDark: Story = dark;

export const TitleOnly: Story = { args: { eyebrow: undefined } };

export const Level3: Story = {
  args: { level: 3, title: text("版本", "Versions") },
};

// Regression for issue #159: a heading was 19 to 22 px, so it stood out more than the content of its section.
export const LabelSize: Story = {
  args: {
    size: "label",
    title: text("最近開啟", "Recently opened"),
    eyebrow: undefined,
  },
  play: async () => {
    const heading = await screen.findByRole("heading", {
      name: text("最近開啟", "Recently opened"),
      level: 2,
    });
    await expectMeasures(() => heading, {
      height: 12,
      fontSize: 12,
      fontWeight: 500,
      letterSpacing: 1.92,
      color: "ink-mute",
    });
  },
};
export const LabelSizeDark: Story = { ...LabelSize, ...dark };
