import type { Meta, StoryObj } from "@storybook/react-vite";
import { Banner } from "./Banner";
import { Pencil } from "lucide-react";
import { expect, screen } from "storybook/test";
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

// Regression for issue #159: the banner over a page that a member edits had round corners, no line and a fixed icon.
export const Issue159Bar: Story = {
  args: { variant: "bar", icon: Pencil },
  play: async () => {
    const banner = await screen.findByRole("status");
    await expectMeasures(() => banner, {
      borderRadius: 0,
      paddingInline: 20,
      gap: 10,
      fontSize: 14,
      color: "ink-soft",
      backgroundColor: "selected-soft",
      borderBottomWidth: 1,
    });
    await expect(banner.querySelector(".lucide-pencil")).not.toBeNull();
    await expectMeasures(
      () => banner.querySelector(".selah-banner-icon") ?? banner,
      { color: "gold" },
    );
  },
};
export const Issue159BarDark: Story = { ...Issue159Bar, ...dark };
