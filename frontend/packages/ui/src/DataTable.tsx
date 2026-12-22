// Based on starters/tailwind/src/Table.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the columns and rows are data, so each cell can show its column's name in the list that replaces the table
// below the sm breakpoint; sorting has an arrow for the direction, with design tokens only; no column resizing,
// selection, drag and drop, tree rows or footer.
import { ArrowUp } from "lucide-react";
import {
  Cell,
  Column,
  Row,
  Table,
  TableBody,
  TableHeader,
  type Key,
  type SortDescriptor,
  type TableProps,
} from "react-aria-components";
import type { Content } from "./content";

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
    /**
     * - `framed`: a table with its own border and a header on a soft background.
     * - `plain`: a table without a border, for a Card with `padding="none"` that also holds its title.
     * @default 'framed'
     */
    variant?: "framed" | "plain";
    /** What the body shows without rows, such as a StateView. */
    empty?: Content;
  }>;

/**
 * A table whose cells take focus one by one with the arrow keys. Enter on a sortable column header sorts by it. Below
 * the sm breakpoint, each row shows as a card with the name of each column before its cell.
 * The elements keep their grid roles there, so a screen reader still reads column names and the sort.
 */
export function DataTable<Row extends Readonly<{ id: Key }>>({
  columns,
  rows,
  empty,
  variant = "framed",
  ...props
}: Readonly<DataTableProps<Row>>) {
  return (
    <div className="selah-data-table" data-variant={variant}>
      <Table {...props} className="selah-data-table-grid">
        <TableHeader className="selah-data-table-header">
          {columns.map(({ id, name, isRowHeader, allowsSorting, align }) => (
            <Column
              key={id}
              id={id}
              textValue={name}
              isRowHeader={isRowHeader}
              allowsSorting={allowsSorting}
              className="selah-data-table-column"
              data-align={align}
            >
              {name}
              {allowsSorting === true ? (
                <ArrowUp
                  aria-hidden
                  strokeWidth={1.5}
                  className="selah-data-table-arrow"
                />
              ) : null}
            </Column>
          ))}
        </TableHeader>
        <TableBody
          items={rows}
          dependencies={[columns]}
          renderEmptyState={() => empty}
          className="selah-data-table-body"
        >
          {(item: Readonly<Row>) => (
            <Row
              id={item.id}
              columns={columns}
              className="selah-data-table-row"
            >
              {(col: DataTableColumn<Row>) => (
                <Cell className="selah-data-table-cell" data-align={col.align}>
                  <span aria-hidden className="selah-data-table-cell-name">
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
