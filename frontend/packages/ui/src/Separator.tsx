// Based on starters/tailwind/src/Separator.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the `line` and `ornament` variants of the design system's component list, with design tokens only; no
// className or style.
import {
  Separator as AriaSeparator,
  type SeparatorProps as AriaSeparatorProps,
} from "react-aria-components";
import { tv } from "tailwind-variants";

export type SeparatorProps = Omit<
  AriaSeparatorProps,
  "className" | "style" | "elementType"
> &
  Readonly<{
    /**
     * - `line`: a thin line.
     * - `ornament`: a horizontal line with a dot in its middle, between the sections of a page.
     * @default 'line'
     */
    variant?: "line" | "ornament";
  }>;

const line = tv({
  base: "border-none bg-line forced-colors:bg-[ButtonBorder]",
  variants: {
    orientation: {
      horizontal: "h-px w-full",
      vertical: "h-full min-h-8 w-px",
    },
  },
  defaultVariants: { orientation: "horizontal" },
});

export function Separator({ variant = "line", ...props }: SeparatorProps) {
  if (variant === "line")
    return (
      <AriaSeparator
        {...props}
        className={line({ orientation: props.orientation })}
      />
    );
  return (
    <div className="flex w-full items-center gap-3.5">
      <AriaSeparator className={line({ className: "flex-1" })} />
      <span
        aria-hidden
        className="size-1 shrink-0 rounded-full bg-ink-faint forced-colors:bg-[ButtonBorder]"
      />
      <span aria-hidden className={line({ className: "flex-1" })} />
    </div>
  );
}
