import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { GridList, GridListItem, type GridListProps } from "./GridList";
import { dark } from "./play";
import { expectFocusTarget, expectMeasures } from "./storyChecks";
import { text } from "./storyText";

const works = (count: number) =>
  Array.from({ length: count }, (_, index) => (
    <GridListItem key={index + 1} id={index + 1}>
      {text(`作品 ${index + 1}`, `Work ${index + 1}`)}
    </GridListItem>
  ));

const meta = {
  component: GridList,
  args: {
    "aria-label": text("作品", "Works"),
    children: works(20),
    selectionMode: "single",
    defaultSelectedKeys: [2],
  },
  render: (args: Readonly<GridListProps>) => (
    <div className="h-96 max-w-md">
      <GridList {...args} />
    </div>
  ),
} satisfies Meta<typeof GridList>;

export default meta;
type Story = StoryObj<typeof meta>;

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Default: Story = {
  play: async () => {
    const row = await screen.findByRole("row", {
      name: text("作品 1", "Work 1"),
    });
    await expectMeasures(() => row, { fontSize: "fs-md" });
  },
};
export const Dark: Story = dark;

export const Hovered: Story = {
  play: async () => {
    await userEvent.hover(
      screen.getByRole("row", { name: text("作品 1", "Work 1") }),
    );
  },
};

export const Pressed: Story = {
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: screen.getByRole("row", { name: text("作品 1", "Work 1") }),
    });
  },
};

export const Disabled: Story = { args: { disabledKeys: [3] } };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    const selected = screen.getByRole("row", {
      name: text("作品 2", "Work 2"),
    });
    await expect(selected).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{ArrowDown}");
    const next = screen.getByRole("row", { name: text("作品 3", "Work 3") });
    await expect(next).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard(" ");
    await expect(next).toHaveAttribute("aria-selected", "true");
  },
};

// The scale limit of the library is 5,000 works (docs/architecture/README.md).
export const FiveThousandRows: Story = {
  tags: ["!dev"],
  args: { children: works(5000), defaultSelectedKeys: [] },
  play: async () => {
    const grid = screen.getByRole("grid");
    await expect(grid).toHaveAttribute("aria-rowcount", "5000");
    await expect(screen.getAllByRole("row").length).toBeLessThanOrEqual(100);
    await userEvent.tab();
    await expect(
      screen.getByRole("row", { name: text("作品 1", "Work 1") }),
    ).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{End}");
    await expect(
      await screen.findByRole("row", { name: text("作品 5000", "Work 5000") }),
    ).toHaveFocus();
    // Right after End, a hit test at the last row finds the grid until the grid stops scrolling.
    await waitFor(expectFocusTarget);
    await expect(screen.getAllByRole("row").length).toBeLessThanOrEqual(100);
  },
};

const versions = [
  text("樂團", "Band"),
  text("鋼琴", "Piano"),
  text("詩班", "Choir"),
].map((name) => (
  <GridListItem key={name} id={name} textValue={name}>
    <span className="flex flex-col">
      <span>{name}</span>
      <span className="text-fs-2xs text-ink-mute">
        {text("G 調", "Key of G")}
      </span>
    </span>
  </GridListItem>
));

const rowOf = (name: string) => () => screen.getByRole("row", { name });
const list = () => screen.getByRole("grid");

// Regression for issue #159: a dashed list had the frame, the white background and the solid lines of a card.
export const Dashed: Story = {
  args: { variant: "dashed", selectionMode: "none", children: versions },
  play: async () => {
    await screen.findByRole("row", { name: text("詩班", "Choir") });
    await expectMeasures(list, {
      backgroundColor: "transparent",
      borderBottomWidth: 0,
      borderRadius: 0,
    });
    await expectMeasures(rowOf(text("鋼琴", "Piano")), {
      paddingInline: 4,
      gap: 14,
      borderStyle: "dashed",
      borderColor: "line-strong",
      borderBottomWidth: 0,
    });
    await expect(
      getComputedStyle(rowOf(text("鋼琴", "Piano"))()).paddingTop,
    ).toBe("14px");
    // No line above the first row or under the last one.
    await expect(
      getComputedStyle(rowOf(text("樂團", "Band"))()).borderTopWidth,
    ).toBe("0px");
    await expectMeasures(rowOf(text("詩班", "Choir")), {
      borderBottomWidth: 0,
    });
  },
};
export const DashedDark: Story = { ...Dashed, ...dark };

// Regression for issue #159: a plain list had the frame and the lines of a card.
export const Plain: Story = {
  args: { variant: "plain", selectionMode: "none", children: versions },
  play: async () => {
    await screen.findByRole("row", { name: text("詩班", "Choir") });
    await expectMeasures(list, {
      backgroundColor: "transparent",
      borderBottomWidth: 0,
    });
    await expectMeasures(rowOf(text("鋼琴", "Piano")), {
      paddingInline: 12,
      gap: 12,
      borderRadius: 6,
      borderColor: "transparent",
    });
    await expect(
      getComputedStyle(rowOf(text("鋼琴", "Piano"))()).minHeight,
    ).toBe("56px");
    await userEvent.hover(rowOf(text("鋼琴", "Piano"))());
  },
};
export const PlainDark: Story = { ...Plain, ...dark };

// Regression for issue #159: an inset list had the frame and the solid lines of a card.
export const Inset: Story = {
  args: { variant: "inset", selectionMode: "none", children: versions },
  play: async () => {
    await screen.findByRole("row", { name: text("詩班", "Choir") });
    await expectMeasures(list, {
      backgroundColor: "paper",
      borderBottomWidth: 0,
      borderRadius: 0,
    });
    await expectMeasures(rowOf(text("鋼琴", "Piano")), {
      paddingInline: innerWidth >= 768 ? 24 : 18,
      gap: 12,
      borderStyle: "dashed",
      borderColor: "line",
    });
    await expect(
      getComputedStyle(rowOf(text("鋼琴", "Piano"))()).paddingTop,
    ).toBe("10px");
  },
};
export const InsetDark: Story = { ...Inset, ...dark };

// Regression for issue #159: the row of the open report had a check icon and no gold bar.
export const Master: Story = {
  args: {
    variant: "master",
    defaultSelectedKeys: [text("鋼琴", "Piano")],
    children: versions,
  },
  play: async () => {
    await screen.findByRole("row", { name: text("詩班", "Choir") });
    await expectMeasures(rowOf(text("鋼琴", "Piano")), {
      paddingInline: 18,
      backgroundColor: "selected-soft",
      borderStyle: "solid",
      borderColor: "line",
    });
    const selected = rowOf(text("鋼琴", "Piano"))();
    const bar = getComputedStyle(selected, "::before");
    await expect(bar.width).toBe("3px");
    await expect(selected.querySelector("svg")).not.toBeVisible();
  },
};
export const MasterDark: Story = { ...Master, ...dark };
