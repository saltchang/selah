export type BadgeProps = Readonly<{
  children: string | number;
  /**
   * The meaning of the badge. `gold` marks a match or a highlight, such as a hit in search results.
   * `gold-soft` is a count on a light gold background without a border, such as the open reports in the navigation.
   * `danger-soft` is its red counterpart, such as the kind of a report.
   * @default 'neutral'
   */
  tone?:
    "neutral" | "gold" | "gold-soft" | "success" | "danger" | "danger-soft";
}>;

export function Badge({ children, tone = "neutral" }: BadgeProps) {
  return (
    <span className="selah-badge" data-tone={tone}>
      {children}
    </span>
  );
}
