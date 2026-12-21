// Based on starters/tailwind/src/Separator.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the `line` and `ornament` variants of the design system's component list, with design tokens only; no
// className or style.
import {
  Separator as AriaSeparator,
  type SeparatorProps as AriaSeparatorProps,
} from "react-aria-components";

type AriaProps = Omit<
  AriaSeparatorProps,
  "className" | "style" | "elementType"
>;

/**
 * - `line`: a thin line.
 * - `ornament`: a horizontal line with a dot in its middle, between the sections of a page.
 */
export type SeparatorProps =
  | (AriaProps & Readonly<{ variant?: "line" }>)
  | (Omit<AriaProps, "orientation"> & Readonly<{ variant: "ornament" }>);

export function Separator(props: SeparatorProps) {
  if (props.variant !== "ornament")
    return (
      <AriaSeparator
        {...props}
        className="selah-separator"
        data-orientation={props.orientation}
      />
    );
  return (
    <div className="selah-ornament">
      <AriaSeparator {...props} className="selah-separator" />
      <span aria-hidden className="selah-ornament-dot" />
      <span aria-hidden className="selah-separator" />
    </div>
  );
}
