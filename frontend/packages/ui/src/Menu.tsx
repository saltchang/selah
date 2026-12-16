// Based on starters/tailwind/src/Menu.tsx and the dropdown items of ListBox.tsx of adobe/react-spectrum, Apache-2.0
// (see NOTICE.md). Changed: design tokens only and items at least 44 px high; the menu holds its popover; no
// sections or submenus.
import { Check } from "lucide-react";
import type { ReactElement } from "react";
import {
  Menu as AriaMenu,
  MenuItem as AriaMenuItem,
  type MenuItemRenderProps,
  MenuTrigger,
  Popover,
  type PopoverProps,
  Separator,
} from "react-aria-components";
import { Icon } from "./Icon";
import { popoverStyles } from "./popoverStyles";

export { MenuTrigger };

export type MenuProps = Pick<
  PopoverProps,
  "isOpen" | "onOpenChange" | "placement"
> &
  Readonly<{
    /** The name screen readers read for the menu, such as the label of its trigger. */
    "aria-label": string;
    /** The MenuItems and MenuSeparators. */
    children: readonly Readonly<ReactElement>[];
    /** Runs with the `id` of the MenuItem the member picks. */
    onAction?: (id: string) => void;
    /**
     * `single` or `multiple` shows a check next to the selected items.
     * @default 'none'
     */
    selectionMode?: "none" | "single" | "multiple";
    /** The `id`s of the items selected when the menu opens. */
    defaultSelectedKeys?: readonly string[];
    /** The `id`s of the items the member cannot pick. */
    disabledKeys?: readonly string[];
  }>;

/** A menu of operations in a popover. Open it with a MenuTrigger that holds the trigger Button and the Menu. */
export function Menu({
  isOpen,
  onOpenChange,
  placement,
  onAction,
  ...props
}: Readonly<MenuProps>) {
  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement={placement}
      offset={8}
      className={`min-w-48 overflow-auto ${popoverStyles}`}
    >
      <AriaMenu
        {...props}
        onAction={(key) => onAction?.(String(key))}
        className="p-1 outline-0"
      />
    </Popover>
  );
}

export type MenuItemProps = Readonly<{
  /** The value the Menu's `onAction` receives. */
  id: string;
  /** The label of the operation. */
  children: string;
}>;

/** An operation of a Menu. */
export function MenuItem({ id, children }: MenuItemProps) {
  return (
    <AriaMenuItem
      id={id}
      textValue={children}
      className="flex min-h-hit-min cursor-default items-center gap-2 rounded-sm px-3 text-fs-sm text-ink outline-focus -outline-offset-2 transition hover:bg-hover focus-visible:outline-2 pressed:bg-pressed disabled:opacity-50 forced-colors:focus-visible:outline-[Highlight] forced-colors:disabled:text-[GrayText]"
    >
      {({ selectionMode, isSelected }: Readonly<MenuItemRenderProps>) => (
        <>
          {selectionMode === "none" ? null : (
            <span className="flex size-5 items-center">
              {isSelected ? <Icon icon={Check} /> : null}
            </span>
          )}
          <span className="flex-1 truncate">{children}</span>
        </>
      )}
    </AriaMenuItem>
  );
}

/** A line between groups of MenuItems. */
export function MenuSeparator() {
  return <Separator className="mx-3 my-1 border-b border-line" />;
}
