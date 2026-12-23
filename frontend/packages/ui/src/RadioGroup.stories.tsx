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
import { text } from "./storyText";

const meta = {
  component: RadioGroup,
  args: {
    label: text("回報的類型", "Type of the report"),
    defaultValue: "lyrics",
    children: [
      <Radio key="lyrics" value="lyrics">
        {text("歌詞有錯", "Wrong lyrics")}
      </Radio>,
      <Radio key="score" value="score">
        {text("樂譜有錯", "Wrong score")}
      </Radio>,
      <Radio key="other" value="other">
        {text("其他", "Other")}
      </Radio>,
    ],
  },
} satisfies Meta<typeof RadioGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;
const segmented = {
  args: { variant: "segmented", label: text("顯示", "Show") },
} as const;
// The visible ring of a list option is on its round mark, the span that does not hold the hidden input.
const ringOf = (find: Find): Find => visiblePartOf(closest(find, "label"));

export const List: Story = {};
export const ListDark: Story = { ...List, ...dark };

export const Segmented: Story = segmented;
export const SegmentedDark: Story = { ...segmented, ...dark };

export const Hover: Story = {
  play: () => hover(() => screen.getByText(text("樂譜有錯", "Wrong score"))),
};

export const Pressed: Story = {
  ...segmented,
  play: () =>
    holdPress(() => screen.getByText(text("樂譜有錯", "Wrong score"))),
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  args: {
    defaultValue: undefined,
    isInvalid: true,
    errorMessage: text("選一個類型", "Pick a type"),
  },
};
export const InvalidDark: Story = { ...Invalid, ...dark };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const first = () =>
      screen.getByRole("radio", { name: text("歌詞有錯", "Wrong lyrics") });
    await tabTo(first);
    await expectFocusRing(ringOf(first));
    await userEvent.keyboard("{ArrowDown}");
    const second = () =>
      screen.getByRole("radio", { name: text("樂譜有錯", "Wrong score") });
    await expect(second()).toBeChecked();
    await expectFocusRing(ringOf(second));
    await expectTarget(closest(second, "label"));
  },
};

export const SegmentedKeyboard: Story = {
  tags: ["!dev"],
  ...segmented,
  play: async () => {
    const first = () =>
      screen.getByRole("radio", { name: text("歌詞有錯", "Wrong lyrics") });
    await tabTo(first);
    await userEvent.keyboard("{ArrowRight}");
    const second = () =>
      screen.getByRole("radio", { name: text("樂譜有錯", "Wrong score") });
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
    children: [
      text("歌詞有錯", "Wrong lyrics"),
      text("和弦有錯", "Wrong chords"),
      text("樂譜有錯", "Wrong score"),
      text("版本重複", "Duplicate version"),
      text("其他", "Other"),
    ].map((name) => (
      <Radio key={name} value={name}>
        {name}
      </Radio>
    )),
    defaultValue: text("歌詞有錯", "Wrong lyrics"),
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
    await expectMeasures(option(text("歌詞有錯", "Wrong lyrics")), {
      fontSize: "fs-xs",
      height: 44,
    });
    await expectMeasures(option(text("其他", "Other")), {
      fontSize: "fs-xs",
      height: 44,
    });
    await expect(
      option(text("其他", "Other"))().getBoundingClientRect().top,
    ).toBeGreaterThan(
      option(text("歌詞有錯", "Wrong lyrics"))().getBoundingClientRect().bottom,
    );
  },
};
