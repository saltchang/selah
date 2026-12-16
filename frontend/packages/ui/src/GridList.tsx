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
import { tv } from "tailwind-variants";
import { Button } from "./Button";
import type { Content } from "./content";
import { focusRing } from "./focusRing";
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
    selectedKeys?: readonly Key[];
    defaultSelectedKeys?: readonly Key[];
    disabledKeys?: readonly Key[];
  }>;

/** A list that fills the height of its container and scrolls. Give the container a height. */
export function GridList(props: Readonly<GridListProps>) {
  return (
    <Virtualizer
      layout={ListLayout}
      layoutOptions={{ estimatedRowHeight: ESTIMATED_ROW_HEIGHT }}
    >
      <AriaGridList
        {...props}
        className="relative h-full w-full overflow-auto rounded-sm border border-line bg-card font-sans"
      />
    </Virtualizer>
  );
}

const row = tv({
  extend: focusRing,
  base: "group flex min-h-hit-min w-full cursor-default items-center gap-3 border-b border-line px-4 py-2 text-fs-md text-ink -outline-offset-2 transition select-none disabled:opacity-50 forced-colors:disabled:text-[GrayText]",
  variants: {
    isSelected: {
      false: "hover:bg-hover pressed:bg-pressed",
      true: "bg-selected forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]",
    },
  },
});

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
      className={row}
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
          <span className="flex min-w-0 flex-1 items-center gap-3">
            {children}
          </span>
          {selectionMode === "none" ? null : (
            <Check
              aria-hidden
              className="invisible size-5 shrink-0 text-ink group-selected:visible"
              strokeWidth={1.5}
            />
          )}
        </>
      )}
    </AriaGridListItem>
  );
}
