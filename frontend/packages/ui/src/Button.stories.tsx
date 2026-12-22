import type { Meta, StoryObj } from "@storybook/react-vite";
import { Moon, Pencil, Plus, Search } from "lucide-react";
import { Button, type ButtonProps } from "./Button";
import { Icon } from "./Icon";
import { dark, viewport } from "./play";
import { expectFocusTarget, expectMeasures, expectTarget } from "./storyChecks";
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

// Issue #159: the button looks that the prototype has and the component had not.
export const Issue159Variants: Story = {
  render: () => (
    <div className="flex w-80 flex-col items-start gap-3 p-2">
      <Button variant="chip">
        <>
          <Icon icon={Pencil} tone="gold" />
          Edit
        </>
      </Button>
      <Button variant="dashed">
        <>
          <Icon icon={Plus} />
          Add from library
        </>
      </Button>
      <Button variant="dashed-large">New playlist</Button>
      <Button variant="dashed-icon" aria-label="Add member">
        <Icon icon={Plus} />
      </Button>
      <Button variant="dashed-row">
        <>
          <Icon icon={Plus} />
          Add section
        </>
      </Button>
      <Button variant="danger-text">Delete playlist</Button>
      <Button variant="icon-square" aria-label="Dark theme">
        <Icon icon={Moon} />
      </Button>
      <Button variant="floating-card">
        <>
          <Icon icon={Plus} />
          Playlist
        </>
      </Button>
      <Button variant="floating-icon" aria-label="Create">
        <Icon icon={Plus} />
      </Button>
    </div>
  ),
  play: async () => {
    const button = (name: string) => () => screen.getByRole("button", { name });
    const iconOf = (name: string) => () =>
      button(name)().querySelector("svg") ?? document.body;
    await expectMeasures(button("Edit"), {
      height: 36,
      fontSize: 13,
      color: "ink-soft",
      borderColor: "line",
    });
    await expectMeasures(iconOf("Edit"), { width: 14, color: "gold" });
    await expectMeasures(button("Add from library"), {
      height: 36,
      fontSize: 13,
      color: "ink-mute",
      borderColor: "line",
      borderStyle: "dashed",
      paddingInline: 16,
      gap: 8,
    });
    await expectMeasures(button("New playlist"), {
      height: 44,
      fontSize: 14,
      color: "ink-mute",
      backgroundColor: "card",
      borderColor: "line",
      borderStyle: "dashed",
    });
    await expectMeasures(button("Add member"), {
      width: 32,
      height: 32,
      color: "ink-mute",
      borderColor: "line",
      borderStyle: "dashed",
    });
    await expectMeasures(button("Add section"), {
      width: 304,
      height: 52,
      fontSize: 14,
      fontWeight: 500,
      color: "ink-mute",
      borderColor: "line",
      borderStyle: "dashed",
      borderRadius: 6,
      paddingInline: 14,
      gap: 8,
      justifyContent: "start",
    });
    await expectMeasures(button("Delete playlist"), {
      height: 44,
      fontSize: 14,
      color: "danger",
      borderColor: "transparent",
    });
    await expectMeasures(button("Dark theme"), {
      width: 44,
      height: 44,
      borderColor: "line",
      borderRadius: 6,
    });
    await expectMeasures(button("Playlist"), {
      height: 48,
      color: "ink",
      backgroundColor: "card",
    });
    await expectMeasures(button("Create"), {
      width: 60,
      height: 60,
      color: "on-primary",
      backgroundColor: "primary",
    });
    await expectTarget(button("Edit"));
    await expectTarget(button("Add from library"));
    await expectTarget(button("Add member"));
  },
};
export const Issue159VariantsDark: Story = { ...Issue159Variants, ...dark };

// Issue #159: the prototype's round floating button is 56 px below the xl breakpoint.
export const Issue159FloatingIconNarrow: Story = {
  ...viewport(1199),
  args: {
    variant: "floating-icon",
    "aria-label": "New playlist",
    children: <Icon icon={Plus} />,
  },
  play: async () => {
    const button = () => screen.getByRole("button", { name: "New playlist" });
    await expectMeasures(button, { width: 56, height: 56 });
  },
};
