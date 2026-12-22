import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen } from "storybook/test";
import { dark, viewport } from "./play";
import { Disc3, Mail, Music, Sparkles, User } from "lucide-react";
import { closest, expectMeasures, type Find } from "./storyChecks";
import { Thumbnail } from "./Thumbnail";

const meta = {
  component: Thumbnail,
  args: { icon: Music },
} satisfies Meta<typeof Thumbnail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Work: Story = { args: { shape: "circle", tone: "ink" } };
export const WorkDark: Story = { ...Work, ...dark };

export const Album: Story = {
  args: { icon: Disc3, shape: "square", tone: "neutral", label: "Album" },
};
export const AlbumDark: Story = { ...Album, ...dark };

export const Person: Story = {
  args: { icon: User, shape: "circle", tone: "neutral" },
};
export const PersonDark: Story = { ...Person, ...dark };

export const Theme: Story = {
  args: { icon: Sparkles, shape: "circle", tone: "gold" },
};
export const ThemeDark: Story = { ...Theme, ...dark };

const thumbnail =
  (name: string): Find =>
  () =>
    closest(() => screen.getByText(name), ".selah-thumbnail")();
const iconOf =
  (name: string): Find =>
  () =>
    thumbnail(name)().querySelector("svg") ?? document.body;

// Issue #159: the sizes of the prototype's shortcuts, versions, albums and pending invitations.
export const Issue159Sizes: Story = {
  ...viewport(1200),
  render: () => (
    <div className="flex items-start gap-4">
      <Thumbnail icon={Music} size="xs" label="Shortcut" />
      <Thumbnail icon={Music} size="sm" label="Version" />
      <Thumbnail icon={Disc3} label="Album row" tone="neutral" />
      <Thumbnail icon={Disc3} size="lg" label="Preview" tone="neutral" />
      <Thumbnail icon={Disc3} size="xl" label="Cover" tone="neutral" />
      <Thumbnail
        icon={Mail}
        size="sm"
        shape="circle"
        tone="dashed"
        label="Invitation"
      />
      <Thumbnail text="S" tone="neutral" label="Songs of Praise" />
    </div>
  ),
  play: async () => {
    await expectMeasures(thumbnail("Shortcut"), {
      width: 32,
      height: 32,
      borderRadius: 8,
      color: "ink-soft",
    });
    await expectMeasures(thumbnail("Version"), { width: 36, height: 36 });
    await expectMeasures(thumbnail("Album row"), {
      width: 44,
      height: 44,
      color: "ink-soft",
      backgroundColor: "paper-soft",
    });
    await expectMeasures(thumbnail("Preview"), { width: 76, height: 76 });
    await expectMeasures(iconOf("Preview"), { width: 36 });
    await expectMeasures(thumbnail("Cover"), { width: 180, height: 180 });
    await expectMeasures(iconOf("Cover"), { width: 52 });
    await expectMeasures(thumbnail("Invitation"), {
      width: 36,
      borderStyle: "dashed",
      borderColor: "line",
      backgroundColor: "paper",
      color: "ink-mute",
    });
    await expectMeasures(() => screen.getByText("S"), {
      fontSize: "fs-lg",
      color: "ink-soft",
    });
  },
};
export const Issue159SizesDark: Story = {
  ...Issue159Sizes,
  globals: { ...Issue159Sizes.globals, ...dark.globals },
};

export const Issue159CoverNarrow: Story = {
  ...viewport(639),
  args: { icon: Disc3, size: "xl", label: "Cover", tone: "neutral" },
  play: async () => {
    await expectMeasures(thumbnail("Cover"), { width: 132, height: 132 });
  },
};

export const Issue159CoverMedium: Story = {
  ...Issue159CoverNarrow,
  ...viewport(767),
  play: async () => {
    await expectMeasures(thumbnail("Cover"), { width: 156, height: 156 });
  },
};
