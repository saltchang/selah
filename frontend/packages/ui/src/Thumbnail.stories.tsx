import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen } from "storybook/test";
import { dark, viewport } from "./play";
import { Disc3, Mail, Music, Sparkles, User } from "lucide-react";
import { closest, expectMeasures, type Find } from "./storyChecks";
import { Thumbnail } from "./Thumbnail";
import { text } from "./storyText";

const meta = {
  component: Thumbnail,
  args: { icon: Music },
} satisfies Meta<typeof Thumbnail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Work: Story = {
  tags: ["untranslated"],
  args: { shape: "circle", tone: "ink" },
};
export const WorkDark: Story = { tags: ["untranslated"], ...Work, ...dark };

export const Album: Story = {
  args: {
    icon: Disc3,
    shape: "square",
    tone: "neutral",
    label: text("專輯", "Album"),
  },
};
export const AlbumDark: Story = { ...Album, ...dark };

export const Person: Story = {
  tags: ["untranslated"],
  args: { icon: User, shape: "circle", tone: "neutral" },
};
export const PersonDark: Story = { tags: ["untranslated"], ...Person, ...dark };

export const Theme: Story = {
  tags: ["untranslated"],
  args: { icon: Sparkles, shape: "circle", tone: "gold" },
};
export const ThemeDark: Story = { tags: ["untranslated"], ...Theme, ...dark };

const thumbnail =
  (name: string): Find =>
  () =>
    closest(() => screen.getByText(name), ".selah-thumbnail")();
const iconOf =
  (name: string): Find =>
  () =>
    thumbnail(name)().querySelector("svg") ?? document.body;

// Issue #159: the sizes of the prototype's shortcuts, versions, albums and pending invitations.
export const Sizes: Story = {
  tags: ["untranslated"],
  ...viewport(1200),
  render: () => (
    <div className="flex items-start gap-4">
      <Thumbnail icon={Music} size="xs" label={text("捷徑", "Shortcut")} />
      <Thumbnail icon={Music} size="sm" label={text("版本", "Version")} />
      <Thumbnail
        icon={Disc3}
        label={text("專輯列", "Album row")}
        tone="neutral"
      />
      <Thumbnail
        icon={Disc3}
        size="lg"
        label={text("預覽", "Preview")}
        tone="neutral"
      />
      <Thumbnail
        icon={Disc3}
        size="xl"
        label={text("封面", "Cover")}
        tone="neutral"
      />
      <Thumbnail
        icon={Mail}
        size="sm"
        shape="circle"
        tone="dashed"
        label={text("邀請", "Invitation")}
      />
      <Thumbnail text="S" tone="neutral" label="Songs of Praise" />
    </div>
  ),
  play: async () => {
    await expectMeasures(thumbnail(text("捷徑", "Shortcut")), {
      width: 32,
      height: 32,
      borderRadius: 8,
      color: "ink-soft",
    });
    await expectMeasures(thumbnail(text("版本", "Version")), {
      width: 36,
      height: 36,
    });
    await expectMeasures(thumbnail(text("專輯列", "Album row")), {
      width: 44,
      height: 44,
      color: "ink-soft",
      backgroundColor: "paper-soft",
    });
    await expectMeasures(thumbnail(text("預覽", "Preview")), {
      width: 76,
      height: 76,
    });
    await expectMeasures(iconOf(text("預覽", "Preview")), { width: 36 });
    await expectMeasures(thumbnail(text("封面", "Cover")), {
      width: 180,
      height: 180,
    });
    await expectMeasures(iconOf(text("封面", "Cover")), { width: 52 });
    await expectMeasures(thumbnail(text("邀請", "Invitation")), {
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
export const SizesDark: Story = {
  tags: ["untranslated"],
  ...Sizes,
  globals: { ...Sizes.globals, ...dark.globals },
};

// Issue #159: the prototype's cover is 132 px wide below the sm breakpoint.
export const CoverNarrow: Story = {
  ...viewport(639),
  args: {
    icon: Disc3,
    size: "xl",
    label: text("封面", "Cover"),
    tone: "neutral",
  },
  play: async () => {
    await expectMeasures(thumbnail(text("封面", "Cover")), {
      width: 132,
      height: 132,
    });
  },
};

// Issue #159: the prototype's cover is 156 px wide below the md breakpoint.
export const CoverMedium: Story = {
  ...CoverNarrow,
  ...viewport(767),
  play: async () => {
    await expectMeasures(thumbnail(text("封面", "Cover")), {
      width: 156,
      height: 156,
    });
  },
};
