import type { Meta, StoryObj } from "@storybook/react-vite";
import { Banner } from "./Banner";
import { Pencil } from "lucide-react";
import { expect, screen } from "storybook/test";
import { dark } from "./play";
import { expectMeasures } from "./storyChecks";
import { text } from "./storyText";

const meta = {
  component: Banner,
  args: {
    children: text(
      "你正在編輯這個作品。儲存後，成員就會看到修改。",
      "You are editing this work. Members see the changes once you save them.",
    ),
  },
} satisfies Meta<typeof Banner>;

export default meta;
type Story = StoryObj<typeof meta>;

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Info: Story = {
  play: async () => {
    const banner = await screen.findByText(
      new RegExp(text("你正在編輯這個作品", "You are editing this work"), "u"),
    );
    await expectMeasures(() => banner, { fontSize: 14 });
  },
};
export const InfoDark: Story = { ...Info, ...dark };

export const Warning: Story = {
  args: {
    tone: "warning",
    children: text(
      "這份詮釋是建議。使用前請對照樂譜。",
      "The interpretation is a suggestion. Check it against the score before you use it.",
    ),
  },
};
export const WarningDark: Story = { ...Warning, ...dark };

export const Danger: Story = {
  args: {
    tone: "danger",
    children: text(
      "無法儲存修改。請再試一次。",
      "The changes could not be saved. Try again.",
    ),
  },
};
export const DangerDark: Story = { ...Danger, ...dark };

// Regression for issue #159: the banner over a page that a member edits had round corners, no line and a fixed icon.
export const Bar: Story = {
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
export const BarDark: Story = { ...Bar, ...dark };
