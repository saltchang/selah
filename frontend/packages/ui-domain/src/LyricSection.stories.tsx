import type { Meta, StoryObj } from "@storybook/react-vite";
import { dark } from "@selah/ui/play";
import { expectMeasures } from "@selah/ui/storyChecks";
import { expect, screen } from "storybook/test";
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
    const chord = screen.getByText(/^G +G7/);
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

const firstLine = "Amazing grace, how sweet the sound";
const lyric = () => screen.getByText(firstLine);
const lineHeight = () => Math.round(lyric().getBoundingClientRect().height);

// Regression for issue #159: the lines of the version's page were 2 times the text's height apart.
export const Issue159PageLines: Story = {
  play: async () => {
    const { fontSize } = getComputedStyle(lyric());
    await expect(lineHeight()).toBe(
      Math.round(Number.parseFloat(fontSize) * 1.85),
    );
    await expectMeasures(lyric, { fontSize: "fs-lg", textAlign: "start" });
    const section = screen.getByRole("group");
    await expect(getComputedStyle(section).paddingTop).toBe("14px");
  },
};

// Regression for issue #159: the chords were as far from their own line as from the line above.
export const Issue159ChordLines: Story = {
  args: chords,
  play: async () => {
    const chord = screen.getByText(/^G +G7/);
    await expectMeasures(() => chord, {
      fontSize: "fs-sm",
      letterSpacing: 0.6,
      paddingInline: 4,
    });
    const own = lyric().getBoundingClientRect().top;
    const next = screen.getByText(/^G +D/).getBoundingClientRect().top;
    await expect(own - chord.getBoundingClientRect().bottom).toBe(4);
    await expect(next - lyric().getBoundingClientRect().bottom).toBe(14);
  },
};

// Regression for issue #159: the lyrics of the score page were at the start of the line.
export const Issue159Score: Story = {
  args: { size: "score" },
  render: (args) => (
    <div className="max-w-2xl">
      <LyricSection {...args} />
      <LyricSection {...args} kind="chorus" label="Chorus" />
      <LyricSection {...args} kind="bridge" label="Bridge" />
    </div>
  ),
  play: async () => {
    const [verse, chorus, bridge] = screen.getAllByText(firstLine);
    if (!verse || !chorus || !bridge) throw new Error("a section is missing");
    await expectMeasures(() => verse, {
      fontSize: "fs-xl",
      textAlign: "center",
      height: Number.parseFloat(getComputedStyle(verse).fontSize) * 2,
    });
    await expectMeasures(() => chorus, { fontWeight: 500 });
    await expectMeasures(() => bridge, { color: "ink-soft" });
    await expectMeasures(() => screen.getByText("Verse 1"), {
      textAlign: "start",
    });
    await expectMeasures(() => screen.getByRole("group", { name: "Chorus" }), {
      borderColor: "line",
      borderStyle: "solid",
    });
  },
};
export const Issue159ScoreDark: Story = { ...Issue159Score, ...dark };

const wide = () => innerWidth >= 1200;

// Regression for issue #159: the lyrics of service mode had one size, 40 to 44 px, in the regular weight.
export const Issue159Service: Story = {
  args: { ...chords, size: "service" },
  play: async () => {
    await expectMeasures(lyric, {
      fontSize: wide() ? "fs-3xl" : "fs-2xl",
      fontWeight: 500,
      textAlign: "center",
    });
    const { fontSize } = getComputedStyle(lyric());
    await expect(lineHeight()).toBe(
      Math.round(Number.parseFloat(fontSize) * 1.55),
    );
    await expectMeasures(() => screen.getByText(/^G +G7/), {
      fontSize: wide() ? "fs-lg" : "fs-sm",
    });
    const section = screen.getByRole("group");
    await expect(getComputedStyle(section).paddingTop).toBe("22px");
    await expect(getComputedStyle(section).paddingBottom).toBe("28px");
  },
};

export const Issue159ServiceLarge: Story = {
  args: {
    size: "service",
    textSize: "lg",
    kind: "chorus",
    label: "Chorus",
  },
  play: async () => {
    const label = screen.getByText("Chorus");
    await expectMeasures(() => label, {
      fontSize: "fs-xs",
      color: "gold-text",
    });
    await expect(getComputedStyle(label).marginBottom).toBe("32px");
    await expectMeasures(lyric, {
      fontSize: wide() ? "fs-display" : "fs-3xl",
      fontWeight: 500,
    });
  },
};

export const Issue159ServiceExtraLarge: Story = {
  args: { size: "service", textSize: "xl", kind: "bridge" },
  play: async () => {
    await expectMeasures(() => screen.getByText("Verse 1"), {
      fontSize: "fs-xs",
    });
    await expectMeasures(lyric, {
      fontSize: wide() ? 51.3333 : "fs-display",
      color: "service-ink-mute",
    });
  },
};
