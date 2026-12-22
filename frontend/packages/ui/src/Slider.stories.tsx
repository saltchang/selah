import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { Slider } from "./Slider";
import {
  type Find,
  closest,
  expectFocusRing,
  expectTarget,
  holdPress,
  hover,
  tabTo,
  visiblePartOf,
} from "./storyChecks";
import { text } from "./storyText";

const meta = {
  component: Slider,
  args: {
    label: text("縮放", "Zoom"),
    defaultValue: 100,
    minValue: 50,
    maxValue: 200,
    step: 10,
  },
} satisfies Meta<typeof Slider>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;
// The thumb is a 44 px area around a 20 px dot, which shows the ring.
const thumbOf = (find: Find): Find => closest(find, ".selah-slider-thumb");

export const Default: Story = {};
export const DefaultDark: Story = { ...Default, ...dark };

export const Compact: Story = {
  tags: ["untranslated"],
  args: {
    variant: "compact",
    defaultValue: 1.2,
    minValue: 0.5,
    maxValue: 5,
    step: 0.05,
    formatOptions: { style: "percent" },
  },
};
export const CompactDark: Story = {
  tags: ["untranslated"],
  ...Compact,
  ...dark,
};

export const Hover: Story = {
  play: () => hover(thumbOf(() => screen.getByRole("slider"))),
};

export const Pressed: Story = {
  play: () => holdPress(thumbOf(() => screen.getByRole("slider"))),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const input = () => screen.getByRole("slider");
    await tabTo(input);
    const thumb = thumbOf(input);
    await expectFocusRing(visiblePartOf(thumb));
    await expectTarget(thumb);
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expect(input()).toHaveValue("120");
  },
};
