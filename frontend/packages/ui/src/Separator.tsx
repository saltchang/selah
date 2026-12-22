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
 * - `ornament`: a horizontal line with a flower in its middle, between the sections of a page.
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
      <svg aria-hidden viewBox="0 0 24 24" className="selah-ornament-flower">
        {[0, 60, 120, 180, 240, 300].map((angle) => (
          <path
            key={angle}
            d="M12 11 10 5a2 2 0 1 1 4 0Z"
            transform={`rotate(${angle} 12 12)`}
          />
        ))}
      </svg>
      <span aria-hidden className="selah-separator" />
    </div>
  );
}
