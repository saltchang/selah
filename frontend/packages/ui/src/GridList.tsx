// Based on starters/tailwind/src/GridList.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the list always renders through a Virtualizer, so only the rows in view are in the DOM; a row is at least
// 44 px high and a selected row has a check icon besides its color, with design tokens only; a row that the list lets
// the member drag has a drag Button; no horizontal orientation, header, checkbox, className or style.
import { Check, GripVertical } from "lucide-react";
import {
  GridList as AriaGridList,
  GridListItem as AriaGridListItem,
  ListLayout,
  Virtualizer,
  type GridListItemProps as AriaGridListItemProps,
  type GridListItemRenderProps,
  type GridListProps as AriaGridListProps,
  type Key,
} from "react-aria-components";
import { Button } from "./Button";
import type { Content } from "./content";
import { Icon } from "./Icon";

// The height of a row before the Virtualizer measures it: a row with a title and one line of secondary text.
const ESTIMATED_ROW_HEIGHT = 56;

export type GridListProps = Pick<
  AriaGridListProps<object>,
  | "aria-label"
  | "aria-labelledby"
  | "selectionMode"
  | "disallowEmptySelection"
  | "onAction"
  | "onSelectionChange"
> &
  Readonly<{
    children: Content;
    /**
     * - `framed`: a card with a line between the rows.
     * - `dashed`: no card, and a dashed line between the rows, such as the songs of an album or a playlist.
     * - `plain`: no card and no line, such as the versions of a work.
     * - `inset`: as wide as the Card around it, with a dashed line between the rows, such as the versions in a search
     *   result.
     * - `master`: a card beside the detail of its selected row. A gold bar at the start of the row marks the selection
     *   instead of a check icon.
     * @default 'framed'
     */
    variant?: "framed" | "dashed" | "plain" | "inset" | "master";
    selectedKeys?: readonly Key[];
    defaultSelectedKeys?: readonly Key[];
    disabledKeys?: readonly Key[];
  }>;

/** A list that fills the height of its container and scrolls. Give the container a height. */
export function GridList({
  variant = "framed",
  ...props
}: Readonly<GridListProps>) {
  return (
    <Virtualizer
      layout={ListLayout}
      layoutOptions={{ estimatedRowHeight: ESTIMATED_ROW_HEIGHT }}
    >
      <AriaGridList
        {...props}
        className="selah-grid-list"
        data-variant={variant}
      />
    </Virtualizer>
  );
}

/** A row whose children are not text needs `textValue`, which typeahead and screen readers use. */
export type GridListItemProps = Pick<
  AriaGridListItemProps,
  "id" | "isDisabled"
> &
  Readonly<
    | { children: string; textValue?: string }
    | { children: Exclude<Content, string>; textValue: string }
  >;

export function GridListItem({
  children,
  ...props
}: Readonly<GridListItemProps>) {
  return (
    <AriaGridListItem
      textValue={typeof children === "string" ? children : undefined}
      {...props}
      className="selah-grid-list-item"
    >
      {({
        allowsDragging,
        selectionMode,
      }: Readonly<
        Pick<GridListItemRenderProps, "allowsDragging" | "selectionMode">
      >) => (
        <>
          {allowsDragging ? (
            <Button slot="drag" variant="icon">
              <Icon icon={GripVertical} />
            </Button>
          ) : null}
          <span className="selah-grid-list-item-content">{children}</span>
          {selectionMode === "none" ? null : (
            <Check
              aria-hidden
              className="selah-grid-list-item-check"
              strokeWidth={1.5}
            />
          )}
        </>
      )}
    </AriaGridListItem>
  );
}
