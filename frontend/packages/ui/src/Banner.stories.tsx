import type { Meta, StoryObj } from "@storybook/react-vite";
import { Banner } from "./Banner";
import { screen } from "storybook/test";
import { dark } from "./play";
import { expectMeasures } from "./storyChecks";

const meta = {
  component: Banner,
  args: {
    children:
      "You are editing this work. Members see the changes once you save them.",
  },
} satisfies Meta<typeof Banner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Info: Story = {};
export const InfoDark: Story = { ...Info, ...dark };

export const Warning: Story = {
  args: {
    tone: "warning",
    children:
      "The interpretation is a suggestion. Check it against the score before you use it.",
  },
};
export const WarningDark: Story = { ...Warning, ...dark };

export const Danger: Story = {
  args: {
    tone: "danger",
    children: "The changes could not be saved. Try again.",
  },
};
export const DangerDark: Story = { ...Danger, ...dark };

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Issue159FontSize: Story = {
  play: async () => {
    const banner = await screen.findByText(/You are editing this work/);
    await expectMeasures(() => banner, { fontSize: 14 });
  },
};
