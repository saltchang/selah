import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import {
  Disclosure,
  DisclosureGroup,
  DisclosureHeader,
  DisclosurePanel,
} from "./Disclosure";
import { expectFocusTarget } from "./storyChecks";

const meta = {
  component: Disclosure,
  args: {
    children: [
      <DisclosureHeader key="header">Chinese · 2 versions</DisclosureHeader>,
      <DisclosurePanel key="panel">
        Piano version, Band version
      </DisclosurePanel>,
    ],
  },
} satisfies Meta<typeof Disclosure>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Collapsed: Story = {};
export const CollapsedDark: Story = { ...Collapsed, ...dark };

export const Expanded: Story = { args: { defaultExpanded: true } };
export const ExpandedDark: Story = { ...Expanded, ...dark };

export const Group: Story = {
  render: () => (
    <DisclosureGroup defaultExpandedKeys={["zh"]}>
      <Disclosure id="zh">
        <DisclosureHeader>Chinese · 2 versions</DisclosureHeader>
        <DisclosurePanel>Piano version, Band version</DisclosurePanel>
      </Disclosure>
      <Disclosure id="en">
        <DisclosureHeader>English · 1 version</DisclosureHeader>
        <DisclosurePanel>Hymn version</DisclosurePanel>
      </Disclosure>
    </DisclosureGroup>
  ),
};
export const GroupDark: Story = { ...Group, ...dark };

export const Hovered: Story = {
  play: async () => {
    await userEvent.hover(screen.getByRole("button"));
  },
};

export const Pressed: Story = {
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: screen.getByRole("button"),
    });
  },
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Keyboard: Story = {
  play: async () => {
    await userEvent.tab();
    const trigger = screen.getByRole("button", {
      name: "Chinese · 2 versions",
    });
    await expect(trigger).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{Enter}");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(screen.getByText("Piano version, Band version")).toBeVisible();
  },
};
