import { Card } from "./Card";

export type StatCardProps = Readonly<{
  label: string;
  /** The value as the screen formats it, such as `1,248`. */
  value: string;
  /** The change in a period, such as `+6 this month`. */
  change?: string;
  /** `gold` marks a change that the member should notice. @default 'neutral' */
  changeTone?: "neutral" | "gold";
}> &
  (
    | Readonly<{ href?: undefined }>
    | Readonly<{
        /** The screen with the details. The whole card is then a link. */
        href: string;
        isDisabled?: boolean;
      }>
  );

/** One figure: its label, its value and its change. */
export function StatCard({
  label,
  value,
  change,
  changeTone = "neutral",
  ...link
}: StatCardProps) {
  const content = (
    <span className="selah-stat">
      <span className="selah-stat-label">{label}</span>
      <span className="selah-stat-value">{value}</span>
      {change === undefined ? null : (
        <span className="selah-stat-change" data-tone={changeTone}>
          {change}
        </span>
      )}
    </span>
  );
  return link.href === undefined ? (
    <Card>{content}</Card>
  ) : (
    <Card variant="pressable" href={link.href} isDisabled={link.isDisabled}>
      {content}
    </Card>
  );
}
