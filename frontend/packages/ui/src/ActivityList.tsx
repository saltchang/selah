import { Badge, type BadgeProps } from "./Badge";
import type { Content } from "./content";
import { Icon, type IconProps } from "./Icon";

export type ActivityEvent = Readonly<{
  id: string;
  /** What happened, such as who added which work. Links in it lead to the work. */
  text: Content;
  /** A line under the text, such as the version or the reason. */
  meta?: string;
  /** When it happened: `dateTime` is machine-readable, such as an ISO 8601 string; `label` is the text shown. */
  time: Readonly<{ dateTime: string; label: string }>;
}> &
  (
    | Readonly<{
        icon: IconProps["icon"];
        /** The color of the icon: `gold` for an addition, `danger` for a report. @default 'neutral' */
        tone?: "neutral" | "gold" | "danger";
        badge?: undefined;
      }>
    | Readonly<{
        /** The kind of the event, such as the kind of a report. It takes the place of the icon. */
        badge: BadgeProps;
      }>
  );

export type ActivityListProps = Readonly<{
  "aria-label": string;
  /** The events, newest first. */
  events: readonly ActivityEvent[];
}>;

function Lead(event: Readonly<ActivityEvent>) {
  if (event.badge !== undefined) return <Badge {...event.badge} />;
  return (
    <span className="selah-activity-icon" data-tone={event.tone ?? "neutral"}>
      <Icon icon={event.icon} size="xsmall" />
    </span>
  );
}

/**
 * Events in the order of time. Each row has its own inline padding, so put the list in a Card with `padding="none"`.
 * Show an empty list with StateView instead.
 */
export function ActivityList({
  "aria-label": label,
  events,
}: ActivityListProps) {
  return (
    <ol aria-label={label} className="selah-activity-list">
      {events.map((event) => (
        <li key={event.id} className="selah-activity">
          <Lead {...event} />
          <div className="selah-activity-content">
            <p className="selah-activity-text">{event.text}</p>
            {event.meta === undefined ? null : (
              <p className="selah-activity-meta">{event.meta}</p>
            )}
          </div>
          <time dateTime={event.time.dateTime} className="selah-activity-time">
            {event.time.label}
          </time>
        </li>
      ))}
    </ol>
  );
}
