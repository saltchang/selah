import type { ReactNode } from "react";

// The props Icon passes to a Lucide icon component. Every Lucide icon, such as `Search`, matches this type.
type Glyph = (
  props: Readonly<{
    "aria-hidden": true;
    className: string;
    strokeWidth: number;
  }>,
) => ReactNode;

export type IconProps = Readonly<{
  /** A Lucide icon component, such as `Search` from `lucide-react`. */
  icon: Glyph;
  /** The name a screen reader reads. Without it, the icon is decorative and hidden from screen readers. */
  label?: string;
}>;

// A labelled icon keeps its name in text, which screen readers read and which follows the page's language.
export function Icon({ icon: Glyph, label }: IconProps) {
  return (
    <>
      <Glyph aria-hidden className="selah-icon" strokeWidth={1.5} />
      {label === undefined ? null : (
        <span className="selah-visually-hidden">{label}</span>
      )}
    </>
  );
}
