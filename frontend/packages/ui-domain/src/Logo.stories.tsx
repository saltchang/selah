import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectMeasures } from "@selah/ui/storyChecks";
import { expect, screen } from "storybook/test";
import { Logo } from "./Logo";

const meta = { component: Logo } satisfies Meta<typeof Logo>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Wordmark: Story = { args: { variant: "wordmark" } };
export const WordmarkDark: Story = { ...Wordmark, ...dark };

export const Mark: Story = { args: { variant: "mark" } };
export const MarkDark: Story = { ...Mark, ...dark };

export const Small: Story = { args: { size: "sm" } };

// Regression for issue #159: the mark was 28 px beside the 16 px name, and the letters were 0.1em apart.
export const Issue159Wordmark: Story = {
  play: async () => {
    const logo = screen.getByText("Selah");
    await expectMeasures(() => logo, { gap: 10, fontSize: "fs-md" });
    await expect(getComputedStyle(logo).letterSpacing).toBe(
      `${Number.parseFloat(getComputedStyle(logo).fontSize) * 0.32}px`,
    );
    await expectMeasures(() => logo.querySelector("svg") ?? logo, {
      width: 20,
      height: 20,
    });
  },
};
