// Based on starters/tailwind/src/Menu.tsx and the dropdown items of ListBox.tsx of adobe/react-spectrum, Apache-2.0
// (see NOTICE.md). Changed: design tokens only and items at least 44 px high; the menu holds its popover; no
// sections or submenus.
import { Check } from "lucide-react";
import type { Content } from "./content";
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

export { MenuTrigger };

export type MenuProps = Pick<
  PopoverProps,
  "isOpen" | "onOpenChange" | "placement"
> &
  Readonly<{
    /** The name screen readers read for the menu, such as the label of its trigger. */
    "aria-label": string;
    /** The MenuItems and MenuSeparators. */
    children: Content;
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
      className="selah-popover selah-menu-popover"
    >
      <AriaMenu
        {...props}
        onAction={(key) => onAction?.(String(key))}
        className="selah-menu"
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
    <AriaMenuItem id={id} textValue={children} className="selah-menu-item">
      {({ selectionMode, isSelected }: Readonly<MenuItemRenderProps>) => (
        <>
          {selectionMode === "none" ? null : (
            <span className="selah-menu-item-check">
              {isSelected ? <Icon icon={Check} /> : null}
            </span>
          )}
          <span className="selah-menu-item-label">{children}</span>
        </>
      )}
    </AriaMenuItem>
  );
}

/** A line between groups of MenuItems. */
export function MenuSeparator() {
  return <Separator className="selah-menu-separator" />;
}
