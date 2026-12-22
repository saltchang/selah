import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { GridList, GridListItem, type GridListProps } from "./GridList";
import { dark } from "./play";
import { expectFocusTarget, expectMeasures } from "./storyChecks";

const works = (count: number) =>
  Array.from({ length: count }, (_, index) => (
    <GridListItem key={index + 1} id={index + 1}>
      {`Work ${index + 1}`}
    </GridListItem>
  ));

const meta = {
  component: GridList,
  args: {
    "aria-label": "Works",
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

export const Default: Story = {};
export const Dark: Story = dark;

export const Hovered: Story = {
  play: async () => {
    await userEvent.hover(screen.getByRole("row", { name: "Work 1" }));
  },
};

export const Pressed: Story = {
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: screen.getByRole("row", { name: "Work 1" }),
    });
  },
};

export const Disabled: Story = { args: { disabledKeys: [3] } };

export const Keyboard: Story = {
  play: async () => {
    await userEvent.tab();
    const selected = screen.getByRole("row", { name: "Work 2" });
    await expect(selected).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{ArrowDown}");
    const next = screen.getByRole("row", { name: "Work 3" });
    await expect(next).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard(" ");
    await expect(next).toHaveAttribute("aria-selected", "true");
  },
};

// The scale limit of the library is 5,000 works (docs/architecture/README.md).
export const FiveThousandRows: Story = {
  args: { children: works(5000), defaultSelectedKeys: [] },
  play: async () => {
    const grid = screen.getByRole("grid");
    await expect(grid).toHaveAttribute("aria-rowcount", "5000");
    await expect(screen.getAllByRole("row").length).toBeLessThanOrEqual(100);
    await userEvent.tab();
    await expect(screen.getByRole("row", { name: "Work 1" })).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{End}");
    await expect(
      await screen.findByRole("row", { name: "Work 5000" }),
    ).toHaveFocus();
    // Right after End, a hit test at the last row finds the grid until the grid stops scrolling.
    await waitFor(expectFocusTarget);
    await expect(screen.getAllByRole("row").length).toBeLessThanOrEqual(100);
  },
};

// Regression for issue #159: the styles set no font size, so the text took the 16 to 17 px of the page.
export const Issue159FontSize: Story = {
  play: async () => {
    const row = await screen.findByRole("row", { name: "Work 1" });
    await expectMeasures(() => row, { fontSize: "fs-md" });
  },
};
