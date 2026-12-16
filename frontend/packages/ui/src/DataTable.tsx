// Based on starters/tailwind/src/Table.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the columns and rows are data, so each cell can show its column's name in the list that replaces the table
// below the sm breakpoint; sorting has an arrow for the direction, with design tokens only; no column resizing,
// selection, drag and drop, tree rows or footer.
import { ArrowUp } from "lucide-react";
import {
  Cell,
  type CellRenderProps,
  Column,
  type ColumnRenderProps,
  Row,
  Table,
  TableBody,
  TableHeader,
  type Key,
  type SortDescriptor,
  type TableProps,
} from "react-aria-components";
import { tv } from "tailwind-variants";
import type { Content } from "./content";
import { focusRing } from "./focusRing";

export type { SortDescriptor };

export type DataTableColumn<Row> = Readonly<{
  id: string;
  /** The column's name, in the header and, below the sm breakpoint, before each cell of the column. */
  name: string;
  /** The column whose cell names its row for screen readers, such as the member's name. Set it on one column. */
  isRowHeader?: boolean;
  allowsSorting?: boolean;
  /** `end` for numbers and dates, which line up on the right. @default 'start' */
  align?: "start" | "end";
  cell: (row: Readonly<Row>) => Content;
}>;

export type DataTableProps<Row extends Readonly<{ id: Key }>> = Pick<
  TableProps,
  "aria-label" | "aria-labelledby"
> &
  Readonly<{
    sortDescriptor?: Readonly<SortDescriptor>;
    onSortChange?: (descriptor: Readonly<SortDescriptor>) => void;
    columns: readonly DataTableColumn<Row>[];
    /** The rows in the order to show them. The screen sorts them when `onSortChange` gives a new sort. */
    rows: readonly Row[];
    disabledKeys?: readonly Key[];
    /** What the body shows without rows, such as a StateView. */
    empty?: Content;
  }>;

// Below the sm breakpoint every part of the table is a block, so a row stacks its cells as a card and the page does not
// scroll horizontally. The elements keep their grid roles, so a screen reader still reads column names and the sort.
const table =
  "w-full border-separate border-spacing-0 font-sans text-fs-sm text-ink max-sm:block";

const header =
  "bg-paper-soft max-sm:flex max-sm:flex-wrap max-sm:gap-x-2 max-sm:border-b max-sm:border-line max-sm:px-2";

const column = tv({
  extend: focusRing,
  base: "h-hit-min cursor-default border-b border-line px-4 text-fs-2xs font-medium tracking-wide text-ink-mute -outline-offset-2 max-sm:border-0 max-sm:px-2",
  variants: {
    allowsSorting: { true: "hover:text-ink pressed:bg-pressed" },
    align: { start: "text-start", end: "text-end" },
  },
});

const row = tv({
  extend: focusRing,
  base: "cursor-default -outline-offset-2 hover:bg-hover disabled:opacity-50 forced-colors:disabled:text-[GrayText] max-sm:flex max-sm:flex-col max-sm:border-b max-sm:border-line max-sm:py-2",
});

const cell = tv({
  extend: focusRing,
  base: "h-hit-min border-b border-line px-4 py-2 -outline-offset-2 group-last/body:border-b-0 max-sm:flex max-sm:h-auto max-sm:min-h-hit-min max-sm:items-center max-sm:gap-3 max-sm:border-0",
  variants: {
    align: { start: "text-start", end: "text-end max-sm:text-start" },
  },
});

const arrow = (sortDirection: ColumnRenderProps["sortDirection"]): string =>
  `ms-1 inline size-4 align-text-bottom text-ink-mute transition-transform motion-reduce:transition-none ${
    sortDirection === undefined ? "invisible" : ""
  } ${sortDirection === "descending" ? "rotate-180" : ""}`;

/**
 * A table whose cells take focus one by one with the arrow keys. Enter on a sortable column header sorts by it. Below
 * the sm breakpoint, each row shows as a card with the name of each column before its cell.
 */
export function DataTable<Row extends Readonly<{ id: Key }>>({
  columns,
  rows,
  empty,
  ...props
}: Readonly<DataTableProps<Row>>) {
  return (
    <div className="overflow-x-auto rounded-sm border border-line bg-card max-sm:overflow-visible">
      <Table {...props} className={table}>
        <TableHeader className={header}>
          {columns.map(({ id, name, isRowHeader, allowsSorting, align }) => (
            <Column
              key={id}
              id={id}
              textValue={name}
              isRowHeader={isRowHeader}
              allowsSorting={allowsSorting}
              className={(renderProps: Readonly<ColumnRenderProps>) =>
                column({ ...renderProps, align })
              }
            >
              {({ sortDirection }: Readonly<ColumnRenderProps>) => (
                <>
                  {name}
                  {allowsSorting === true ? (
                    <ArrowUp
                      aria-hidden
                      strokeWidth={1.5}
                      className={arrow(sortDirection)}
                    />
                  ) : null}
                </>
              )}
            </Column>
          ))}
        </TableHeader>
        <TableBody
          items={rows}
          dependencies={[columns]}
          renderEmptyState={() => empty}
          className="group/body max-sm:block"
        >
          {(item: Readonly<Row>) => (
            <Row id={item.id} columns={columns} className={row}>
              {(col: DataTableColumn<Row>) => (
                <Cell
                  className={(renderProps: Readonly<CellRenderProps>) =>
                    cell({ ...renderProps, align: col.align })
                  }
                >
                  <span
                    aria-hidden
                    className="w-1/3 shrink-0 text-fs-2xs font-medium tracking-wide text-ink-mute sm:hidden"
                  >
                    {col.name}
                  </span>
                  {col.cell(item)}
                </Cell>
              )}
            </Row>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
