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
    <ol aria-label={label} className="selah-activity-list">
      {events.map(({ id, icon, text, meta, time }) => (
        <li key={id} className="selah-activity">
          <span className="selah-activity-icon">
            <Icon icon={icon} />
          </span>
          <div className="selah-activity-content">
            <p className="selah-activity-text">{text}</p>
            {meta === undefined ? null : (
              <p className="selah-activity-meta">{meta}</p>
            )}
          </div>
          <time dateTime={time.dateTime} className="selah-activity-time">
            {time.label}
          </time>
        </li>
      ))}
    </ol>
  );
}
