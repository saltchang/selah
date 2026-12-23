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
import { text } from "./storyText";

const meta = {
  component: Disclosure,
  args: {
    children: [
      <DisclosureHeader key="header">
        {text("中文 · 2 個版本", "Chinese · 2 versions")}
      </DisclosureHeader>,
      <DisclosurePanel key="panel">
        {text("鋼琴版、樂團版", "Piano version, Band version")}
      </DisclosurePanel>,
    ],
  },
} satisfies Meta<typeof Disclosure>;

export default meta;
type Story = StoryObj<typeof meta>;

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Collapsed: Story = {
  play: async () => {
    const header = await screen.findByRole("button", {
      name: text("中文 · 2 個版本", "Chinese · 2 versions"),
    });
    await expectMeasures(() => header, { fontSize: "fs-md" });
  },
};
export const CollapsedDark: Story = { ...Collapsed, ...dark };

export const Expanded: Story = { args: { defaultExpanded: true } };
export const ExpandedDark: Story = { ...Expanded, ...dark };

export const Group: Story = {
  render: () => (
    <DisclosureGroup defaultExpandedKeys={["zh"]}>
      <Disclosure id="zh">
        <DisclosureHeader>
          {text("中文 · 2 個版本", "Chinese · 2 versions")}
        </DisclosureHeader>
        <DisclosurePanel>
          {text("鋼琴版、樂團版", "Piano version, Band version")}
        </DisclosurePanel>
      </Disclosure>
      <Disclosure id="en">
        <DisclosureHeader>
          {text("英文 · 1 個版本", "English · 1 version")}
        </DisclosureHeader>
        <DisclosurePanel>{text("聖詩版", "Hymn version")}</DisclosurePanel>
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
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    const trigger = screen.getByRole("button", {
      name: text("中文 · 2 個版本", "Chinese · 2 versions"),
    });
    await expect(trigger).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{Enter}");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(
      screen.getByText(text("鋼琴版、樂團版", "Piano version, Band version")),
    ).toBeVisible();
  },
};
