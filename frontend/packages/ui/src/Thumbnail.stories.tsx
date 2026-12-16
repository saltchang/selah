import type { Meta, StoryObj } from "@storybook/react-vite";
import { Disc3, Music, Sparkles, User } from "lucide-react";
import { Thumbnail } from "./Thumbnail";

const meta = {
  component: Thumbnail,
  args: { icon: Music },
} satisfies Meta<typeof Thumbnail>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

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
