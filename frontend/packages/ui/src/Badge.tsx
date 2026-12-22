export type BadgeProps = Readonly<{
  children: string | number;
  /**
   * The meaning of the badge. `gold` marks a match or a highlight, such as a hit in search results.
   * @default 'neutral'
   */
  tone?: "neutral" | "gold" | "success" | "danger";
}>;

export function Badge({ children, tone = "neutral" }: BadgeProps) {
  return (
    <span className="selah-badge" data-tone={tone}>
      {children}
    </span>
  );
}
