// Based on starters/tailwind/src/Popover.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only and no arrow; the popover holds a dialog, so focus moves into it and returns to the
// trigger when it closes.
import type { Content } from "./content";
import {
  Dialog,
  Popover as AriaPopover,
  type PopoverProps as AriaPopoverProps,
} from "react-aria-components";

export type PopoverProps = Pick<
  AriaPopoverProps,
  "isOpen" | "onOpenChange" | "placement"
> &
  Readonly<{
    /** The name screen readers read for the popover, such as the name of its trigger. */
    "aria-label": string;
    /** The content. A Button with `slot="close"` closes the popover. */
    children: Content;
  }>;

/** An overlay next to the element that opens it. Open it with a DialogTrigger. */
export function Popover({
  "aria-label": label,
  children,
  ...props
}: Readonly<PopoverProps>) {
  return (
    <AriaPopover {...props} offset={8} className="selah-popover">
      <Dialog aria-label={label} className="selah-popover-dialog">
        {children}
      </Dialog>
    </AriaPopover>
  );
}
