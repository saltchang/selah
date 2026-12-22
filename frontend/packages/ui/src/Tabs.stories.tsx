import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { dark } from "./play";
import { expectFocusTarget, expectMeasures } from "./storyChecks";
import { Tab, TabList, TabPanel, Tabs } from "./Tabs";
import { text } from "./storyText";

const meta = {
  component: Tabs,
  args: {
    variant: "underline",
    children: [
      <TabList key="list" aria-label={text("作品", "Work")}>
        <Tab id="versions">{text("版本", "Versions")}</Tab>
        <Tab id="lyrics">{text("歌詞", "Lyrics")}</Tab>
        <Tab id="scores">{text("樂譜", "Scores")}</Tab>
      </TabList>,
      <TabPanel key="versions" id="versions">
        {text("三個版本。", "Three versions.")}
      </TabPanel>,
      <TabPanel key="lyrics" id="lyrics">
        {text("兩種語言的歌詞。", "Lyrics in two languages.")}
      </TabPanel>,
      <TabPanel key="scores" id="scores">
        {text("兩份樂譜。", "Two scores.")}
      </TabPanel>,
    ],
  },
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

// Regression for issue #159: the line under the selected tab was dark and as wide as the tab, and the text of the
// first tab did not line up with the content under it.
export const Underline: Story = {
  play: async () => {
    const tab = await screen.findByRole("tab", {
      name: text("版本", "Versions"),
    });
    await expectMeasures(() => tab, {
      height: 44,
      paddingInline: 12,
      fontWeight: 500,
    });
    const list = screen.getByRole("tablist");
    await expectMeasures(() => list, { gap: 2 });
    const panel = (await screen.findByRole("tabpanel")).getBoundingClientRect();
    const box = tab.getBoundingClientRect();
    await expect(box.left + 12).toBe(panel.left);
    const line = await waitFor(() => {
      const indicator = tab.querySelector(".selah-tab-indicator");
      if (indicator === null) throw new Error("no indicator");
      return indicator;
    });
    await expectMeasures(() => line, {
      width: Math.round(box.width - 24),
      borderBottomWidth: 2,
    });
    const probe = document.createElement("span");
    probe.style.color = "var(--color-gold)";
    list.append(probe);
    const gold = getComputedStyle(probe).color;
    probe.remove();
    await expect(getComputedStyle(line).borderBottomColor).toBe(gold);
  },
};
export const UnderlineDark: Story = { ...Underline, ...dark };

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Segmented: Story = {
  args: { variant: "segmented" },
  play: async () => {
    const tab = await screen.findByRole("tab", {
      name: text("歌詞", "Lyrics"),
    });
    await expectMeasures(() => tab, { fontSize: 15 });
    const panel = await screen.findByRole("tabpanel");
    await expectMeasures(() => panel, { fontSize: "fs-md" });
  },
};
export const SegmentedDark: Story = { ...Segmented, ...dark };

export const Hovered: Story = {
  args: { variant: "segmented" },
  play: async () => {
    await userEvent.hover(
      await screen.findByRole("tab", { name: text("歌詞", "Lyrics") }),
    );
  },
};

export const Pressed: Story = {
  args: { variant: "segmented" },
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: await screen.findByRole("tab", { name: text("歌詞", "Lyrics") }),
    });
  },
};

export const Disabled: Story = { args: { disabledKeys: ["scores"] } };

export const Keyboard: Story = {
  tags: ["!dev"],
  args: { variant: "segmented" },
  play: async () => {
    const versions = await screen.findByRole("tab", {
      name: text("版本", "Versions"),
    });
    await userEvent.tab();
    await expect(versions).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{ArrowRight}");
    const lyrics = screen.getByRole("tab", { name: text("歌詞", "Lyrics") });
    await expect(lyrics).toHaveFocus();
    await expectFocusTarget();
    await expect(lyrics).toHaveAttribute("aria-selected", "true");
    await expect(screen.getByRole("tabpanel")).toHaveTextContent(
      text("兩種語言的歌詞。", "Lyrics in two languages."),
    );
  },
};

export const UnderlineKeyboard: Story = {
  tags: ["!dev"],
  ...Keyboard,
  args: { variant: "underline" },
  // The first tab starts 12 px before the list, so without the padding a part of its hit target is off the page.
  render: (args) => (
    <div className="p-4">
      <Tabs {...args} />
    </div>
  ),
};
