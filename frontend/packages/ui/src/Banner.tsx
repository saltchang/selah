import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { ReactElement } from "react";
import { tv } from "tailwind-variants";
import { Icon } from "./Icon";

export type BannerProps = Readonly<{
  /** The message. */
  children: string | Readonly<ReactElement>;
  /**
   * - `info`: a state the member should know, such as editing or being offline.
   * - `warning`: a caution before the member acts, such as an interpretation that may be wrong.
   * - `danger`: an error that stops the member, which screen readers read at once.
   * @default 'info'
   */
  tone?: "info" | "warning" | "danger";
}>;

const banner = tv({
  slots: {
    root: "flex items-start gap-2.5 rounded-md px-3.5 py-3 font-sans text-fs-xs text-ink-soft forced-colors:border",
    glyph: "flex",
  },
  variants: {
    tone: {
      info: { root: "bg-paper-soft", glyph: "text-gold" },
      warning: { root: "bg-selected", glyph: "text-gold" },
      danger: { root: "bg-paper-soft text-ink", glyph: "text-danger" },
    },
  },
  defaultVariants: { tone: "info" },
});

const glyphs = { info: Info, warning: TriangleAlert, danger: CircleAlert };

/** A message that stays at the top of a screen or in a section. Each tone has its own icon, so color is not the only cue. */
export function Banner({ children, tone = "info" }: BannerProps) {
  const { root, glyph } = banner({ tone });
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={root()}>
      <span className={glyph()}>
        <Icon icon={glyphs[tone]} />
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
