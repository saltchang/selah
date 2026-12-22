import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { Card } from "./Card";
import {
  DataTable,
  type DataTableColumn,
  type DataTableProps,
  type SortDescriptor,
} from "./DataTable";
import { dark, viewport } from "./play";
import {
  expectFocusTarget,
  expectMeasures,
  type Measures,
} from "./storyChecks";
import { text } from "./storyText";

type Member = Readonly<{
  id: string;
  name: string;
  email: string;
  role: string;
  lastActive: string;
}>;

const members: readonly Member[] = [
  {
    id: "m1",
    name: "Grace Lin",
    email: "grace@example.org",
    role: text("編輯者", "Editor"),
    lastActive: "2026-12-14",
  },
  {
    id: "m2",
    name: "Aaron Wu",
    email: "aaron@example.org",
    role: text("管理員", "Admin"),
    lastActive: "2026-12-16",
  },
  {
    id: "m3",
    name: "Esther Chen",
    email: "esther@example.org",
    role: text("成員", "Member"),
    lastActive: "2026-11-30",
  },
];

const columns: readonly DataTableColumn<Member>[] = [
  {
    id: "name",
    name: text("姓名", "Name"),
    isRowHeader: true,
    allowsSorting: true,
    cell: (row) => row.name,
  },
  { id: "email", name: text("電子郵件", "Email"), cell: (row) => row.email },
  {
    id: "role",
    name: text("角色", "Role"),
    allowsSorting: true,
    cell: (row) => row.role,
  },
  {
    id: "lastActive",
    name: text("上次使用", "Last active"),
    allowsSorting: true,
    align: "end",
    cell: (row) => <time dateTime={row.lastActive}>{row.lastActive}</time>,
  },
];

const collator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

const sorted = (
  rows: readonly Member[],
  sort: Readonly<SortDescriptor>,
): readonly Member[] => {
  const key = sort.column as keyof Member;
  const factor = sort.direction === "descending" ? -1 : 1;
  return rows.toSorted((a, b) => factor * collator.compare(a[key], b[key]));
};

function SortedTable(props: Readonly<DataTableProps<Member>>) {
  const [sort, setSort] = useState<Readonly<SortDescriptor> | undefined>(
    undefined,
  );
  return (
    <DataTable
      {...props}
      rows={sort === undefined ? props.rows : sorted(props.rows, sort)}
      {...(sort === undefined ? {} : { sortDescriptor: sort })}
      onSortChange={setSort}
    />
  );
}

const meta = {
  component: DataTable<Member>,
  args: { "aria-label": text("成員名單", "Members"), columns, rows: members },
  render: (args: Readonly<DataTableProps<Member>>) => (
    <div className="p-1">
      <SortedTable {...args} />
    </div>
  ),
} satisfies Meta<typeof DataTable<Member>>;

export default meta;
type Story = StoryObj<typeof meta>;

const header = async (name: string) =>
  screen.findByRole("columnheader", { name });

export const Default: Story = {};
export const Dark: Story = dark;

export const Hovered: Story = {
  play: async () => {
    await userEvent.hover(await header(text("姓名", "Name")));
  },
};

export const Pressed: Story = {
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: await header(text("姓名", "Name")),
    });
  },
};

export const Disabled: Story = { args: { disabledKeys: ["m2"] } };

export const Empty: Story = {
  args: {
    rows: [],
    empty: (
      <p className="p-4 text-fs-sm text-ink-mute">
        {text("沒有符合的成員。", "No members match.")}
      </p>
    ),
  },
};
export const EmptyDark: Story = { ...Empty, ...dark };

// Only the keyboard moves between the cells and sorts by a column.
export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await header(text("姓名", "Name"));
    await userEvent.tab();
    const first = screen.getByRole("row", { name: "Grace Lin" });
    await expect(first).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expect(
      within(first).getByRole("gridcell", { name: /grace@example.org/ }),
    ).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{ArrowDown}");
    const next = screen.getByRole("row", { name: "Aaron Wu" });
    await expect(
      within(next).getByRole("gridcell", { name: /aaron@example.org/ }),
    ).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}{ArrowLeft}");
    const name = await header(text("姓名", "Name"));
    await expect(name).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{Enter}");
    await expect(name).toHaveAttribute("aria-sort", "ascending");
    await waitFor(() =>
      expect(document.querySelector("[data-live-announcer]")).toHaveTextContent(
        text(
          "已依據「姓名」欄遞增排序",
          "sorted by column Name in ascending order",
        ),
      ),
    );
    await expect(screen.getAllByRole("row")[1]).toHaveAccessibleName(
      "Aaron Wu",
    );
    await userEvent.keyboard("{Enter}");
    await expect(name).toHaveAttribute("aria-sort", "descending");
    await expect(screen.getAllByRole("row")[1]).toHaveAccessibleName(
      "Grace Lin",
    );
  },
};

// Below the sm breakpoint, each row is a card with the column names, and the page does not scroll horizontally.
export const Narrow: Story = {
  ...viewport(639),
  play: async () => {
    const row = await screen.findByRole("row", { name: "Grace Lin" });
    await expect(getComputedStyle(row).display).toBe("flex");
    await expect(
      within(row).getByText(text("電子郵件", "Email")),
    ).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      document.documentElement.clientWidth,
    );
  },
};
export const NarrowDark: Story = {
  ...Narrow,
  globals: { ...Narrow.globals, ...dark.globals },
};

// React Aria Components describe a sortable column for screen readers in the locale of the Storybook toolbar.
export const English: Story = {
  tags: ["!dev"],
  globals: { locale: "en" },
  play: async () => {
    await expect(
      await header(text("姓名", "Name")),
    ).toHaveAccessibleDescription("sortable column");
  },
};

export const TraditionalChinese: Story = {
  tags: ["!dev"],
  globals: { locale: "zh-Hant-TW" },
  play: async () => {
    await expect(
      await header(text("姓名", "Name")),
    ).toHaveAccessibleDescription("可排序的欄");
  },
};

const expectHeaderAndCells = async (
  measures: Readonly<{ header: Measures; cell: Measures }>,
): Promise<void> => {
  const email = await header(text("電子郵件", "Email"));
  await expectMeasures(() => email, {
    fontSize: 12,
    fontWeight: 500,
    letterSpacing: 1.68,
    color: "ink-mute",
    ...measures.header,
  });
  await expect(getComputedStyle(email).textTransform).toBe("uppercase");
  const cell = screen.getByRole("gridcell", { name: /grace@example.org/ });
  await expectMeasures(() => cell, { fontSize: 14, ...measures.cell });
};

// Regression for issue #159: the header had 15 px text, and a table could not share a card with its title.
// Regression for issue #159: a column without align was centered, and no row drew a line under it.
export const Wide: Story = {
  ...viewport(1200),
  play: async () => {
    await expectHeaderAndCells({
      header: { paddingInline: 18 },
      cell: { paddingInline: 18 },
    });
    const email = await header(text("電子郵件", "Email"));
    await expectMeasures(() => email, { textAlign: "start" });
    const [, first, second, last] = screen.getAllByRole("row");
    for (const row of [first, second]) {
      const cell = within(row ?? document.body).getAllByRole("gridcell")[0];
      await expectMeasures(() => cell ?? document.body, {
        borderBottomWidth: 1,
      });
    }
    const lastCell = within(last ?? document.body).getAllByRole("gridcell")[0];
    await expectMeasures(() => lastCell ?? document.body, {
      borderBottomWidth: 0,
    });
  },
};
export const WideDark: Story = {
  ...Wide,
  globals: { ...Wide.globals, ...dark.globals },
};

// Issue #159: a table in a card has no frame of its own, and its text lines up with the text of the card.
export const PlainInCard: Story = {
  ...viewport(1200),
  args: { variant: "plain" },
  render: (args: Readonly<DataTableProps<Member>>) => (
    <Card padding="none">
      <SortedTable {...args} />
    </Card>
  ),
  play: async () => {
    await expectHeaderAndCells({
      header: { paddingInline: 20 },
      cell: { paddingInline: 20 },
    });
    const table = screen.getByRole("grid");
    await expectMeasures(() => table.closest(".selah-data-table") ?? table, {
      borderBottomWidth: 0,
      borderRadius: 0,
    });
    const group = screen.getAllByRole("rowgroup")[0];
    await expectMeasures(() => group ?? table, {
      backgroundColor: "transparent",
    });
  },
};
export const PlainInCardDark: Story = {
  ...PlainInCard,
  globals: { ...PlainInCard.globals, ...dark.globals },
};
