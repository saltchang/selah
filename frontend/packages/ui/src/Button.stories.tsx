import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus, Search } from "lucide-react";
import { Button, type ButtonProps } from "./Button";
import { Icon } from "./Icon";
import { dark } from "./play";
import { expectFocusTarget, expectMeasures } from "./storyChecks";
import { expect, screen, userEvent } from "storybook/test";

const meta = {
  component: Button,
  args: { children: "Save" },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = { args: { variant: "primary" } };
export const PrimaryDark: Story = { ...Primary, ...dark };

export const Secondary: Story = { args: { variant: "secondary" } };
export const SecondaryDark: Story = { ...Secondary, ...dark };

export const Ghost: Story = { args: { variant: "ghost", children: "Cancel" } };
export const GhostDark: Story = { ...Ghost, ...dark };

export const Danger: Story = {
  args: { variant: "danger", children: "Delete" },
};
export const DangerDark: Story = { ...Danger, ...dark };

export const IconOnly: Story = {
  args: {
    variant: "icon",
    "aria-label": "Search",
    children: <Icon icon={Search} />,
  },
};
export const IconOnlyDark: Story = { ...IconOnly, ...dark };

export const Floating: Story = {
  args: {
    variant: "floating",
    children: (
      <>
        <Icon icon={Plus} />
        Playlist
      </>
    ),
  },
};
export const FloatingDark: Story = { ...Floating, ...dark };

export const Chip: Story = { args: { variant: "chip", children: "PDF" } };
export const ChipDark: Story = { ...Chip, ...dark };

// A chip is 36 px high; its transparent area must make the hit target 44 px high, including the border. A one-letter
// label, such as a key, keeps the chip narrowest.
export const ChipKeyboard: Story = {
  args: { variant: "chip", children: "G" },
  render: (args: Readonly<ButtonProps>) => (
    <div className="p-2">
      <Button {...args} />
    </div>
  ),
  play: async () => {
    await userEvent.tab();
    const chip = screen.getByRole("button", { name: "G" });
    await expect(chip).toHaveFocus();
    await expectFocusTarget();
  },
};

export const Disabled: Story = { args: { isDisabled: true } };

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Issue159FontSize: Story = {
  render: () => (
    <div className="flex gap-2 p-2">
      <Button variant="primary">Save</Button>
      <Button variant="chip">PDF</Button>
    </div>
  ),
  play: async () => {
    const save = await screen.findByRole("button", { name: "Save" });
    await expectMeasures(() => save, { fontSize: 14 });
    const pdf = screen.getByRole("button", { name: "PDF" });
    await expectMeasures(() => pdf, { fontSize: 13 });
  },
};
