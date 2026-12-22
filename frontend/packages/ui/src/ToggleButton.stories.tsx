import type { Meta, StoryObj } from "@storybook/react-vite";
import { Heart } from "lucide-react";
import { expect, screen, userEvent } from "storybook/test";
import { Icon } from "./Icon";
import {
  expectFocusRing,
  expectTarget,
  holdPress,
  hover,
  tabTo,
} from "./storyChecks";
import { expectMeasures } from "./storyChecks";
import { ToggleButton } from "./ToggleButton";

const meta = {
  component: ToggleButton,
  args: { "aria-label": "收藏", children: <Icon icon={Heart} /> },
} satisfies Meta<typeof ToggleButton>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Off: Story = {};
export const OffDark: Story = { ...Off, ...dark };

export const On: Story = { args: { defaultSelected: true } };
export const OnDark: Story = { ...On, ...dark };

export const WithText: Story = {
  args: { "aria-label": undefined, children: "服事模式：暗" },
};
export const WithTextDark: Story = { ...WithText, ...dark };

export const Hover: Story = {
  play: () => hover(() => screen.getByRole("button")),
};

export const Pressed: Story = {
  play: () => holdPress(() => screen.getByRole("button")),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Keyboard: Story = {
  play: async () => {
    const button = () => screen.getByRole("button");
    await tabTo(button);
    await expectFocusRing(button);
    await expectTarget(button);
    await userEvent.keyboard(" ");
    await expect(button()).toHaveAttribute("aria-pressed", "true");
  },
};

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Issue159FontSize: Story = {
  args: { "aria-label": undefined, children: "服事模式：暗" },
  play: async () => {
    const toggle = await screen.findByRole("button", { name: "服事模式：暗" });
    await expectMeasures(() => toggle, { fontSize: 14 });
  },
};

// Issue #159: the prototype's favorite button has no border, and service mode's buttons are squares with a thin border.
export const Issue159Variants: Story = {
  render: () => (
    <div className="flex gap-3 p-2">
      <ToggleButton variant="plain" aria-label="Off">
        <Icon icon={Heart} />
      </ToggleButton>
      <ToggleButton variant="plain" aria-label="On" defaultSelected>
        <Icon icon={Heart} />
      </ToggleButton>
      <ToggleButton variant="square" aria-label="Square">
        <Icon icon={Heart} />
      </ToggleButton>
    </div>
  ),
  play: async () => {
    const button = (name: string) => () => screen.getByRole("button", { name });
    await expectMeasures(button("Off"), {
      width: 44,
      height: 44,
      color: "ink-mute",
      borderColor: "transparent",
      backgroundColor: "transparent",
    });
    await expectMeasures(button("On"), {
      color: "danger",
      borderColor: "transparent",
      backgroundColor: "transparent",
    });
    // The heart is filled when it is on, so the state shows by more than a color.
    const heart = button("On")().querySelector("svg") ?? document.body;
    await expect(getComputedStyle(heart).fill).toBe(
      getComputedStyle(heart).color,
    );
    await expectMeasures(button("Square"), {
      width: 44,
      height: 44,
      borderColor: "line",
      borderRadius: 6,
    });
  },
};
export const Issue159VariantsDark: Story = { ...Issue159Variants, ...dark };
