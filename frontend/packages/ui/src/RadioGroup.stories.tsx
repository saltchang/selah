import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { Radio, RadioGroup } from "./RadioGroup";
import {
  type Find,
  closest,
  expectFocusRing,
  expectMeasures,
  expectTarget,
  holdPress,
  hover,
  tabTo,
  visiblePartOf,
} from "./storyChecks";

const meta = {
  component: RadioGroup,
  args: {
    label: "回報的類型",
    defaultValue: "lyrics",
    children: [
      <Radio key="lyrics" value="lyrics">
        歌詞有錯
      </Radio>,
      <Radio key="score" value="score">
        樂譜有錯
      </Radio>,
      <Radio key="other" value="other">
        其他
      </Radio>,
    ],
  },
} satisfies Meta<typeof RadioGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;
const segmented = { args: { variant: "segmented", label: "顯示" } } as const;
// The visible ring of a list option is on its round mark, the span that does not hold the hidden input.
const ringOf = (find: Find): Find => visiblePartOf(closest(find, "label"));

export const List: Story = {};
export const ListDark: Story = { ...List, ...dark };

export const Segmented: Story = segmented;
export const SegmentedDark: Story = { ...segmented, ...dark };

export const Hover: Story = {
  play: () => hover(() => screen.getByText("樂譜有錯")),
};

export const Pressed: Story = {
  ...segmented,
  play: () => holdPress(() => screen.getByText("樂譜有錯")),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  args: {
    defaultValue: undefined,
    isInvalid: true,
    errorMessage: "選一個類型",
  },
};
export const InvalidDark: Story = { ...Invalid, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const first = () => screen.getByRole("radio", { name: "歌詞有錯" });
    await tabTo(first);
    await expectFocusRing(ringOf(first));
    await userEvent.keyboard("{ArrowDown}");
    const second = () => screen.getByRole("radio", { name: "樂譜有錯" });
    await expect(second()).toBeChecked();
    await expectFocusRing(ringOf(second));
    await expectTarget(closest(second, "label"));
  },
};

export const SegmentedKeyboard: Story = {
  tags: ["!dev"],
  ...segmented,
  play: async () => {
    const first = () => screen.getByRole("radio", { name: "歌詞有錯" });
    await tabTo(first);
    await userEvent.keyboard("{ArrowRight}");
    const second = () => screen.getByRole("radio", { name: "樂譜有錯" });
    await expect(second()).toBeChecked();
    const option = closest(second, "label");
    await expectFocusRing(option);
    await expectTarget(option);
  },
};

// Issue #159: every option has the same font size, and the options wrap when a row is full.
export const SegmentedWrapped: Story = {
  args: {
    ...segmented.args,
    children: ["歌詞有錯", "和弦有錯", "樂譜有錯", "版本重複", "其他"].map(
      (name) => (
        <Radio key={name} value={name}>
          {name}
        </Radio>
      ),
    ),
    defaultValue: "歌詞有錯",
  },
  decorators: [
    (StoryComponent) => (
      <div className="w-80">
        <StoryComponent />
      </div>
    ),
  ],
  play: async () => {
    const option = (name: string) => (): Element =>
      screen.getByText(name, { selector: "label" });
    await expectMeasures(option("歌詞有錯"), { fontSize: "fs-xs", height: 44 });
    await expectMeasures(option("其他"), { fontSize: "fs-xs", height: 44 });
    await expect(option("其他")().getBoundingClientRect().top).toBeGreaterThan(
      option("歌詞有錯")().getBoundingClientRect().bottom,
    );
  },
};
