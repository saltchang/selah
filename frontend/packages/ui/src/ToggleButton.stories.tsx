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
import { text } from "./storyText";

const meta = {
  component: ToggleButton,
  args: {
    "aria-label": text("收藏", "Favorite"),
    children: <Icon icon={Heart} />,
  },
} satisfies Meta<typeof ToggleButton>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Off: Story = {};
export const OffDark: Story = { ...Off, ...dark };

export const On: Story = { args: { defaultSelected: true } };
export const OnDark: Story = { ...On, ...dark };

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const WithText: Story = {
  args: {
    "aria-label": undefined,
    children: text("服事模式：暗", "Service mode: dark"),
  },
  play: async () => {
    const toggle = await screen.findByRole("button", {
      name: text("服事模式：暗", "Service mode: dark"),
    });
    await expectMeasures(() => toggle, { fontSize: 14 });
  },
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
  tags: ["!dev"],
  play: async () => {
    const button = () => screen.getByRole("button");
    await tabTo(button);
    await expectFocusRing(button);
    await expectTarget(button);
    await userEvent.keyboard(" ");
    await expect(button()).toHaveAttribute("aria-pressed", "true");
  },
};

// Issue #159: the prototype's favorite button has no border, and service mode's buttons are squares with a thin border.
export const Variants: Story = {
  render: () => (
    <div className="flex gap-3 p-2">
      <ToggleButton variant="plain" aria-label={text("關", "Off")}>
        <Icon icon={Heart} />
      </ToggleButton>
      <ToggleButton
        variant="plain"
        aria-label={text("開", "On")}
        defaultSelected
      >
        <Icon icon={Heart} />
      </ToggleButton>
      <ToggleButton variant="square" aria-label={text("方形", "Square")}>
        <Icon icon={Heart} />
      </ToggleButton>
    </div>
  ),
  play: async () => {
    const button = (name: string) => () => screen.getByRole("button", { name });
    await expectMeasures(button(text("關", "Off")), {
      width: 44,
      height: 44,
      color: "ink-mute",
      borderColor: "transparent",
      backgroundColor: "transparent",
    });
    await expectMeasures(button(text("開", "On")), {
      color: "danger",
      borderColor: "transparent",
      backgroundColor: "transparent",
    });
    // The heart is filled when it is on, so the state shows by more than a color.
    const heart =
      button(text("開", "On"))().querySelector("svg") ?? document.body;
    await expect(getComputedStyle(heart).fill).toBe(
      getComputedStyle(heart).color,
    );
    await expectMeasures(button(text("方形", "Square")), {
      width: 44,
      height: 44,
      borderColor: "line",
      borderRadius: 6,
    });
  },
};
export const VariantsDark: Story = { ...Variants, ...dark };
