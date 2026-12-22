import { useState, type ReactElement } from "react";
import {
  DropIndicator,
  type DropTarget,
  GridListContext,
  type Key,
  useDragAndDrop,
} from "react-aria-components";
import { GridList, type GridListProps } from "./GridList";

export type SortableItem = Readonly<{
  id: string;
  /** The text of the item, which a drag carries and screen readers read. */
  textValue: string;
}>;

export type SortableListProps<Item extends SortableItem> = Readonly<{
  "aria-label": string;
  /** The items in their current order. */
  items: readonly Item[];
  /** Renders an item as a GridListItem with the item's `id` and `textValue`. */
  children: (item: Item) => Readonly<ReactElement>;
  /** Runs with the items in their new order after the member moves an item. */
  onReorder: (items: readonly Item[]) => void;
  /**
   * The text screen readers read after a move, such as 「Amazing Grace，第 2 首，共 5 首」. `position` counts from 1.
   */
  movedMessage: (item: Item, position: number, count: number) => string;
  /** The look of the list, as the `variant` of GridList. @default 'framed' */
  variant?: GridListProps["variant"];
  /** The `id`s of the items the member cannot move or open. */
  disabledKeys?: readonly string[];
}>;

// React Aria gives a Set. A Set has methods that change it, so the callbacks take only its `has`.
type Keys = Readonly<{ has: (key: Key) => boolean }>;

type Move = Readonly<{
  keys: Keys;
  target: Readonly<{ key: Key; dropPosition: "before" | "after" | "on" }>;
}>;

/** Moves the items with `keys` next to the target, keeping their order. */
export const reorder = <Item extends SortableItem>(
  items: readonly Item[],
  { keys, target }: Move,
): readonly Item[] => {
  const moved = items.filter(({ id }) => keys.has(id));
  const rest = items.filter(({ id }) => !keys.has(id));
  const at =
    rest.findIndex(({ id }) => id === target.key) +
    (target.dropPosition === "after" ? 1 : 0);
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
};

/**
 * A list whose order the member changes by dragging a row's drag Button, or from the keyboard: Enter on the drag
 * Button, the arrow keys to the new place and Enter again. Give the container a height.
 */
export function SortableList<Item extends SortableItem>({
  items,
  children,
  onReorder,
  movedMessage,
  ...props
}: SortableListProps<Item>) {
  const [message, setMessage] = useState("");
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys: Keys) =>
      items
        .filter(({ id }) => keys.has(id))
        .map(({ textValue }) => ({ "text/plain": textValue })),
    onReorder: (move: Move) => {
      const next = reorder(items, move);
      const first = next.find(({ id }) => move.keys.has(id));
      if (first === undefined) return;
      onReorder(next);
      setMessage(movedMessage(first, next.indexOf(first) + 1, next.length));
    },
    renderDropIndicator: (target: Readonly<DropTarget>) => (
      <DropIndicator target={target} className="selah-drop-indicator" />
    ),
  });
  return (
    <>
      <GridListContext.Provider value={{ dragAndDropHooks }}>
        <GridList {...props}>{items.map(children)}</GridList>
      </GridListContext.Provider>
      <output className="selah-visually-hidden">{message}</output>
    </>
  );
}
