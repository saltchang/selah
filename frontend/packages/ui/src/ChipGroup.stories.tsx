import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { Chip, ChipGroup, type ChipGroupProps } from "./ChipGroup";
import { dark } from "./play";
import { expectFocusTarget, expectMeasures } from "./storyChecks";

const meta = {
  component: ChipGroup,
  args: {
    "aria-label": "Language",
    selectionMode: "single",
    defaultSelectedKeys: ["zh"],
    children: [
      <Chip key="zh" id="zh">
        Chinese
      </Chip>,
      <Chip key="en" id="en">
        English
      </Chip>,
      <Chip key="ja" id="ja">
        Japanese
      </Chip>,
      <Chip key="ko" id="ko">
        Korean
      </Chip>,
    ],
  },
  // The padding keeps the transparent hit area of the chips inside the viewport.
  render: (args: Readonly<ChipGroupProps>) => (
    <div className="p-2">
      <ChipGroup {...args} />
    </div>
  ),
} satisfies Meta<typeof ChipGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Single: Story = {};
export const SingleDark: Story = { ...Single, ...dark };

export const Multiple: Story = {
  args: { selectionMode: "multiple", defaultSelectedKeys: ["zh", "en"] },
};
export const MultipleDark: Story = { ...Multiple, ...dark };

export const Hovered: Story = {
  play: async () => {
    await userEvent.hover(screen.getByRole("row", { name: "English" }));
  },
};

export const Pressed: Story = {
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: screen.getByRole("row", { name: "English" }),
    });
  },
};

export const Disabled: Story = { args: { disabledKeys: ["ko"] } };

export const Keyboard: Story = {
  play: async () => {
    await userEvent.tab();
    const chinese = screen.getByRole("row", { name: "Chinese" });
    await expect(chinese).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{ArrowRight}");
    const english = screen.getByRole("row", { name: "English" });
    await expect(english).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard(" ");
    await expect(english).toHaveAttribute("aria-selected", "true");
    // The selected chip has a check icon and bold text, so its state does not depend on color alone.
    await expect(english.querySelector("svg")).not.toBeNull();
    await expect(
      Number(getComputedStyle(english).fontWeight),
    ).toBeGreaterThanOrEqual(600);
    await expect(chinese).toHaveAttribute("aria-selected", "false");
  },
};

export const OneLetterKeyboard: Story = {
  args: {
    "aria-label": "Key",
    defaultSelectedKeys: [],
    children: [
      <Chip key="c" id="c">
        C
      </Chip>,
      <Chip key="g" id="g">
        G
      </Chip>,
    ],
  },
  play: async () => {
    await userEvent.tab();
    await expect(screen.getByRole("row", { name: "C" })).toHaveFocus();
    await expectFocusTarget();
  },
};

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Issue159FontSize: Story = {
  play: async () => {
    const chip = await screen.findByRole("row", { name: "English" });
    await expectMeasures(() => chip, { fontSize: 13 });
  },
};

// Regression for issue #159: the quick filters of the home page had a solid dark border.
export const Issue159Dashed: Story = {
  args: { variant: "dashed" },
  play: async () => {
    const chip = await screen.findByRole("row", { name: "English" });
    await expectMeasures(() => chip, {
      height: 36,
      borderStyle: "dashed",
      borderColor: "line-strong",
      color: "ink-mute",
    });
    const selected = screen.getByRole("row", { name: "Chinese" });
    await expectMeasures(() => selected, {
      borderStyle: "solid",
      borderColor: "primary",
      color: "on-primary",
    });
  },
};
export const Issue159DashedDark: Story = { ...Issue159Dashed, ...dark };
