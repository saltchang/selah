import type { ReactNode } from "react";

// The props Icon passes to a Lucide icon component. Every Lucide icon, such as `Search`, matches this type.
export type Glyph = (
  props: Readonly<{
    "aria-hidden": true;
    className: string;
    strokeWidth: number;
    "data-size": string;
    "data-tone": string | undefined;
  }>,
) => ReactNode;

export type IconProps = Readonly<{
  /** A Lucide icon component, such as `Search` from `lucide-react`. */
  icon: Glyph;
  /** The name a screen reader reads. Without it, the icon is decorative and hidden from screen readers. */
  label?: string;
  /**
   * 14, 16 or 20 px. An icon in a small Button is 14 px without this prop.
   * @default 'medium'
   */
  size?: "xsmall" | "small" | "medium";
  /** The color of the icon. Without it, the icon takes the color of the text around it. */
  tone?: "gold";
}>;

// A labelled icon keeps its name in text, which screen readers read and which follows the page's language.
export function Icon({ icon: Glyph, label, size = "medium", tone }: IconProps) {
  return (
    <>
      <Glyph
        aria-hidden
        className="selah-icon"
        strokeWidth={1.5}
        data-size={size}
        data-tone={tone}
      />
      {label === undefined ? null : (
        <span className="selah-visually-hidden">{label}</span>
      )}
    </>
  );
}
