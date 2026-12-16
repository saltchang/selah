import type { Meta, StoryObj } from "@storybook/react-vite";
import { dark } from "./play";
import { SectionHeading } from "./SectionHeading";

const meta = {
  component: SectionHeading,
  args: { title: "Recently opened", eyebrow: "Library" },
} satisfies Meta<typeof SectionHeading>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithEyebrow: Story = {};
export const WithEyebrowDark: Story = dark;

export const TitleOnly: Story = { args: { eyebrow: undefined } };

export const Level3: Story = { args: { level: 3, title: "Versions" } };
