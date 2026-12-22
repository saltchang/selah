import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";
import { dark } from "./play";
import { expectFocusTarget, expectMeasures } from "./storyChecks";
import { Tab, TabList, TabPanel, Tabs } from "./Tabs";

const meta = {
  component: Tabs,
  args: {
    variant: "underline",
    children: [
      <TabList key="list" aria-label="Work">
        <Tab id="versions">Versions</Tab>
        <Tab id="lyrics">Lyrics</Tab>
        <Tab id="scores">Scores</Tab>
      </TabList>,
      <TabPanel key="versions" id="versions">
        Three versions.
      </TabPanel>,
      <TabPanel key="lyrics" id="lyrics">
        Lyrics in two languages.
      </TabPanel>,
      <TabPanel key="scores" id="scores">
        Two scores.
      </TabPanel>,
    ],
  },
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Underline: Story = {};
export const UnderlineDark: Story = { ...Underline, ...dark };

export const Segmented: Story = { args: { variant: "segmented" } };
export const SegmentedDark: Story = { ...Segmented, ...dark };

export const Hovered: Story = {
  args: { variant: "segmented" },
  play: async () => {
    await userEvent.hover(await screen.findByRole("tab", { name: "Lyrics" }));
  },
};

export const Pressed: Story = {
  args: { variant: "segmented" },
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: await screen.findByRole("tab", { name: "Lyrics" }),
    });
  },
};

export const Disabled: Story = { args: { disabledKeys: ["scores"] } };

export const Keyboard: Story = {
  args: { variant: "segmented" },
  play: async () => {
    const versions = await screen.findByRole("tab", { name: "Versions" });
    await userEvent.tab();
    await expect(versions).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{ArrowRight}");
    const lyrics = screen.getByRole("tab", { name: "Lyrics" });
    await expect(lyrics).toHaveFocus();
    await expectFocusTarget();
    await expect(lyrics).toHaveAttribute("aria-selected", "true");
    await expect(screen.getByRole("tabpanel")).toHaveTextContent(
      "Lyrics in two languages.",
    );
  },
};

export const UnderlineKeyboard: Story = {
  ...Keyboard,
  args: { variant: "underline" },
};

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Issue159FontSize: Story = {
  args: { variant: "segmented" },
  play: async () => {
    const tab = await screen.findByRole("tab", { name: "Lyrics" });
    await expectMeasures(() => tab, { fontSize: 15 });
    const panel = screen.getByRole("tabpanel");
    await expectMeasures(() => panel, { fontSize: "fs-md" });
  },
};
