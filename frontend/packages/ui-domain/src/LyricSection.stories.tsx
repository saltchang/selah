import type { Meta, StoryObj } from "@storybook/react-vite";
import { dark } from "@selah/ui/play";
import { expectMeasures } from "@selah/ui/storyChecks";
import { screen } from "storybook/test";
import { LyricSection } from "./LyricSection";

const meta = {
  component: LyricSection,
  args: {
    label: "Verse 1",
    lines: [
      { lyric: "Amazing grace, how sweet the sound" },
      { lyric: "That saved a wretch like me" },
    ],
  },
  render: (args) => (
    <div className="max-w-2xl">
      <LyricSection {...args} />
    </div>
  ),
} satisfies Meta<typeof LyricSection>;

export default meta;
type Story = StoryObj<typeof meta>;

const chords = {
  lines: [
    {
      chords: "G        G7       C      G",
      lyric: "Amazing grace, how sweet the sound",
    },
    { chords: "G             D", lyric: "That saved a wretch like me" },
  ],
} as const;

export const Verse: Story = {};
export const VerseDark: Story = dark;

export const Chorus: Story = { args: { label: "Chorus", kind: "chorus" } };
export const ChorusDark: Story = { ...Chorus, ...dark };

export const Bridge: Story = { args: { label: "Bridge", kind: "bridge" } };
export const BridgeDark: Story = { ...Bridge, ...dark };

export const Chords: Story = { args: chords };
export const ChordsDark: Story = { ...Chords, ...dark };

export const Service: Story = { args: { ...chords, size: "service" } };
export const ServiceDark: Story = { ...Service, ...dark };

export const ServiceChorus: Story = {
  args: { label: "Chorus", kind: "chorus", size: "service" },
};
export const ServiceChorusDark: Story = { ...ServiceChorus, ...dark };

// Regression for issue #159: the label lost its size and color, and the chords lost their gold.
export const Issue159LabelAndChords: Story = {
  args: chords,
  play: async () => {
    const label = await screen.findByText("Verse 1");
    await expectMeasures(() => label, { fontSize: 12, color: "gold-text" });
    const chord = screen.getByText(/^G {8}G7/);
    await expectMeasures(() => chord, { color: "gold-text" });
  },
};

// Regression for issue #159: in service mode the label of a verse was in ink, not gold.
export const Issue159ServiceLabel: Story = {
  args: { ...chords, size: "service" },
  play: async () => {
    const label = await screen.findByText("Verse 1");
    await expectMeasures(() => label, { fontSize: 13, color: "gold-text" });
  },
};
