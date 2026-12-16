import { tv } from "tailwind-variants";

export type BadgeProps = Readonly<{
  children: string | number;
  /**
   * The meaning of the badge. `gold` marks a match or a highlight, such as a hit in search results.
   * @default 'neutral'
   */
  tone?: "neutral" | "gold" | "success" | "danger";
}>;

const badge = tv({
  base: "inline-flex shrink-0 items-center rounded-full border bg-paper-soft px-2 py-0.5 font-sans text-fs-3xs leading-none font-medium",
  variants: {
    tone: {
      neutral: "border-line text-ink-mute",
      gold: "border-gold text-gold-text",
      success: "border-success text-success",
      danger: "border-danger text-danger",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ children, tone }: BadgeProps) {
  return <span className={badge({ tone })}>{children}</span>;
}
