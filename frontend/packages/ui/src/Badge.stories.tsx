import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen } from "storybook/test";
import { dark } from "./play";
import { expectMeasures } from "./storyChecks";
import { Badge } from "./Badge";
import { text } from "./storyText";

const meta = {
  component: Badge,
  args: { children: "12" },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Neutral: Story = {
  tags: ["untranslated"],
  args: { tone: "neutral" },
};
export const NeutralDark: Story = {
  tags: ["untranslated"],
  ...Neutral,
  ...dark,
};

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Gold: Story = {
  args: { tone: "gold", children: text("歌詞", "Lyrics") },
  play: async () => {
    const badge = await screen.findByText(text("歌詞", "Lyrics"));
    await expectMeasures(() => badge, { fontSize: 12, color: "gold-text" });
  },
};
export const GoldDark: Story = { ...Gold, ...dark };

export const GoldSoft: Story = {
  tags: ["untranslated"],
  args: { tone: "gold-soft" },
};
export const GoldSoftDark: Story = {
  tags: ["untranslated"],
  ...GoldSoft,
  ...dark,
};

export const DangerSoft: Story = {
  args: { tone: "danger-soft", children: text("錯字", "Typo") },
};
export const DangerSoftDark: Story = { ...DangerSoft, ...dark };

export const Success: Story = {
  args: { tone: "success", children: text("已完成", "Done") },
};
export const SuccessDark: Story = { ...Success, ...dark };

export const Danger: Story = {
  args: { tone: "danger", children: text("待處理", "Open") },
};
export const DangerDark: Story = { ...Danger, ...dark };

// Regression for issue #159: each badge had a beige background, and no badge had only text.
export const OutlineAndPlain: Story = {
  render: () => (
    <div className="flex items-center gap-2">
      <Badge tone="outline">{text("宣召", "Call to worship")}</Badge>
      <Badge tone="plain">BETA</Badge>
    </div>
  ),
  play: async () => {
    const outline = await screen.findByText(text("宣召", "Call to worship"));
    await expectMeasures(() => outline, {
      height: 29,
      fontSize: 12,
      paddingInline: 10,
      backgroundColor: "card",
      borderColor: "line",
      color: "ink-mute",
    });
    const plain = screen.getByText("BETA");
    await expectMeasures(() => plain, {
      fontSize: 12,
      paddingInline: 0,
      backgroundColor: "transparent",
      borderColor: "transparent",
      color: "ink-mute",
    });
    await expect(getComputedStyle(plain).fontFamily).toMatch(/^"?JetBrains/);
  },
};
export const OutlineAndPlainDark: Story = {
  ...OutlineAndPlain,
  ...dark,
};
