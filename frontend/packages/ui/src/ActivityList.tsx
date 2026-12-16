import type { Content } from "./content";
import { Icon, type IconProps } from "./Icon";

export type ActivityEvent = Readonly<{
  id: string;
  icon: IconProps["icon"];
  /** What happened, such as who added which work. Links in it lead to the work. */
  text: Content;
  /** A line under the text, such as the version or the reason. */
  meta?: string;
  /** When it happened: `dateTime` is machine-readable, such as an ISO 8601 string; `label` is the text shown. */
  time: Readonly<{ dateTime: string; label: string }>;
}>;

export type ActivityListProps = Readonly<{
  "aria-label": string;
  /** The events, newest first. */
  events: readonly ActivityEvent[];
}>;

/** Events in the order of time. Show an empty list with StateView instead. */
export function ActivityList({
  "aria-label": label,
  events,
}: ActivityListProps) {
  return (
    <ol aria-label={label} className="flex flex-col font-sans text-ink">
      {events.map(({ id, icon, text, meta, time }) => (
        <li
          key={id}
          className="flex items-start gap-3 border-b border-line py-3 last:border-b-0"
        >
          <span className="mt-0.5 text-ink-mute">
            <Icon icon={icon} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-fs-xs">{text}</p>
            {meta === undefined ? null : (
              <p className="font-mono text-fs-3xs text-ink-mute">{meta}</p>
            )}
          </div>
          <time
            dateTime={time.dateTime}
            className="shrink-0 font-mono text-fs-3xs whitespace-nowrap text-ink-mute"
          >
            {time.label}
          </time>
        </li>
      ))}
    </ol>
  );
}
