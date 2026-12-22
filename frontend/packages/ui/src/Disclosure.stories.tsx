import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import {
  Disclosure,
  DisclosureGroup,
  DisclosureHeader,
  DisclosurePanel,
} from "./Disclosure";
import { dark } from "./play";
import { expectFocusTarget, expectMeasures } from "./storyChecks";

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

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Issue159FontSize: Story = {
  play: async () => {
    const header = await screen.findByRole("button", {
      name: "Chinese · 2 versions",
    });
    await expectMeasures(() => header, { fontSize: "fs-md" });
  },
};
