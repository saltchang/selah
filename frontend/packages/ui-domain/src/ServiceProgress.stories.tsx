import type { Meta, StoryObj } from "@storybook/react-vite";
import { dark } from "@selah/ui/play";
import { expectMeasures } from "@selah/ui/storyChecks";
import { expect, screen } from "storybook/test";
import { ServiceCounter, ServiceProgress } from "./ServiceProgress";
import { text } from "@selah/ui/storyText";

const meta = {
  component: ServiceProgress,
  args: {
    "aria-label": text("歌單進度", "Playlist progress"),
    position: 2,
    count: 5,
    valueText: text("第 2 首，共 5 首", "Song 2 of 5"),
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
      screen.getByRole("progressbar", {
        name: text("歌單進度", "Playlist progress"),
      }),
    ).toHaveAttribute(
      "aria-valuetext",
      text("第 2 首，共 5 首", "Song 2 of 5"),
    );
  },
};
export const Dark: Story = { ...Default, ...dark };

export const Last: Story = {
  args: { position: 5, valueText: text("第 5 首，共 5 首", "Song 5 of 5") },
};

const segments = () => [
  ...(screen.getByRole("progressbar").firstElementChild?.children ?? []),
];
const segment = (index: number) => () => {
  const element = segments()[index];
  if (element === undefined) throw new Error(`no segment ${index}`);
  return element;
};

// Regression for issue #159: the counter was always at the end of the bar.
export const BarWithCounter: Story = {
  tags: ["untranslated"],
  render: (args) => (
    <div className="flex max-w-md flex-col items-center gap-2">
      <ServiceCounter position={args.position} count={args.count} />
      <ServiceProgress {...args} />
    </div>
  ),
  play: async () => {
    const bar = screen.getByRole("progressbar");
    await expect(bar).not.toHaveTextContent("5");
    await expect(bar.getBoundingClientRect().width).toBe(
      bar.parentElement?.getBoundingClientRect().width,
    );
    await expectMeasures(segment(0), { height: 3, backgroundColor: "gold" });
    await expectMeasures(segment(2), { backgroundColor: "line-strong" });
    const position = screen.getByText("2");
    await expectMeasures(() => position, {
      color: "service-ink",
      fontWeight: 500,
    });
    await expectMeasures(() => position.parentElement ?? position, {
      fontSize: "fs-2xs",
      width: 56,
      letterSpacing: 0.52,
      textAlign: "center",
      color: "service-ink-mute",
    });
  },
};
export const BarWithCounterDark: Story = {
  tags: ["untranslated"],
  ...BarWithCounter,
  ...dark,
};

// Regression for issue #159: the sections of a single version had a counter and touching segments.
export const Segments: Story = {
  args: { variant: "segments" },
  play: async () => {
    await expectMeasures(segment(0), {
      height: 4,
      backgroundColor: "service-ink-mute",
    });
    await expectMeasures(segment(1), { backgroundColor: "gold" });
    await expectMeasures(segment(2), { backgroundColor: "line-strong" });
    await expectMeasures(() => segment(0)().parentElement ?? segment(0)(), {
      gap: 4,
    });
  },
};
export const SegmentsDark: Story = { ...Segments, ...dark };
