// Based on starters/tailwind/src/Popover.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only and no arrow; the popover holds a dialog, so focus moves into it and returns to the
// trigger when it closes.
import type { ReactElement } from "react";
import {
  Dialog,
  Popover as AriaPopover,
  type PopoverProps as AriaPopoverProps,
} from "react-aria-components";
import { popoverStyles } from "./popoverStyles";

export type PopoverProps = Pick<
  AriaPopoverProps,
  "isOpen" | "onOpenChange" | "placement"
> &
  Readonly<{
    /** The name screen readers read for the popover, such as the name of its trigger. */
    "aria-label": string;
    /** The content. A Button with `slot="close"` closes the popover. */
    children: Readonly<ReactElement> | readonly Readonly<ReactElement>[];
  }>;

/** An overlay next to the element that opens it. Open it with a DialogTrigger. */
export function Popover({
  "aria-label": label,
  children,
  ...props
}: Readonly<PopoverProps>) {
  return (
    <AriaPopover {...props} offset={8} className={popoverStyles}>
      <Dialog
        aria-label={label}
        className="flex max-w-xs flex-col gap-3 p-4 outline-0"
      >
        {children}
      </Dialog>
    </AriaPopover>
  );
}
