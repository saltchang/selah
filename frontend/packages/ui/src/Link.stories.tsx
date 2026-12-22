import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import { Link } from "./Link";
import { expectMeasures } from "./storyChecks";
import {
  expectFocusRing,
  expectTarget,
  holdPress,
  hover,
  tabTo,
} from "./storyChecks";

const onPress = fn();

const meta = {
  component: Link,
  args: { children: "第 2 版", onPress },
} satisfies Meta<typeof Link>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;
const chip = { args: { variant: "chip" } } as const;

export const Inline: Story = { args: { children: "下載 PDF" } };
export const InlineDark: Story = { ...Inline, ...dark };

export const Chip: Story = chip;
export const ChipDark: Story = { ...chip, ...dark };

export const Hover: Story = {
  ...chip,
  play: () => hover(() => screen.getByRole("link")),
};

export const Pressed: Story = {
  ...chip,
  play: () => holdPress(() => screen.getByRole("link")),
};

export const Disabled: Story = { args: { ...chip.args, isDisabled: true } };

export const Keyboard: Story = {
  ...chip,
  play: async () => {
    const link = () => screen.getByRole("link");
    await tabTo(link);
    await expectFocusRing(link);
    await expectTarget(link);
    await userEvent.keyboard("{Enter}");
    await expect(onPress).toHaveBeenCalledOnce();
  },
};

// WCAG 2.5.8 exempts a link in a sentence from the target size, so the test checks only the focus ring.
export const InlineKeyboard: Story = {
  args: { children: "下載 PDF" },
  play: async () => {
    const link = () => screen.getByRole("link");
    await tabTo(link);
    await expectFocusRing(link);
    await userEvent.keyboard("{Enter}");
    await expect(onPress).toHaveBeenCalledOnce();
  },
};

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Issue159FontSize: Story = {
  ...chip,
  play: async () => {
    const link = await screen.findByRole("link", { name: "第 2 版" });
    await expectMeasures(() => link, { fontSize: 13 });
  },
};

// Regression for issue #159: each text link had an underline, and a chip did not show that it is the current one.
export const Issue159Plain: Story = {
  args: { variant: "plain", children: "所有歌單" },
  play: async () => {
    const link = () => screen.getByRole("link");
    await expectMeasures(link, { fontSize: 13, color: "ink-mute" });
    await expect(getComputedStyle(link()).textDecorationLine).toBe("none");
    await tabTo(link);
    await expectFocusRing(link);
    await expectTarget(link);
  },
};
export const Issue159PlainDark: Story = { ...Issue159Plain, ...dark };

export const Issue159CurrentChip: Story = {
  args: { variant: "chip", "aria-current": "true" },
  play: async () => {
    const link = await screen.findByRole("link", { current: true });
    await expectMeasures(() => link, {
      height: 36,
      fontWeight: 500,
      color: "ink",
      borderColor: "gold",
      backgroundColor: "selected",
    });
  },
};
export const Issue159CurrentChipDark: Story = {
  ...Issue159CurrentChip,
  ...dark,
};
