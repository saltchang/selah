import { Card } from "./Card";

export type StatCardProps = Readonly<{
  label: string;
  /** The value as the screen formats it, such as `1,248`. */
  value: string;
  /** The change in a period, such as `+6 this month`. */
  change?: string;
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
export function StatCard({ label, value, change, ...link }: StatCardProps) {
  const content = (
    <span className="flex flex-col gap-1">
      <span className="text-fs-3xs font-medium tracking-widest text-ink-mute uppercase">
        {label}
      </span>
      <span className="font-mono text-fs-3xl font-medium">{value}</span>
      {change === undefined ? null : (
        <span className="font-mono text-fs-3xs text-gold-text">{change}</span>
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
