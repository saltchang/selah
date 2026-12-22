// Based on starters/tailwind/src/ProgressBar.tsx of adobe/react-spectrum, Apache-2.0 (see @selah/ui's NOTICE.md).
// Changed: one segment per item instead of a bar whose width a style prop sets, and the position as a separate counter;
// design tokens only; no indeterminate state, className or style.
import { ProgressBar } from "react-aria-components";

export type ServiceProgressProps = Readonly<{
  /** The name of the progress, such as 「歌單進度」. */
  "aria-label": string;
  /** The position of the item on view, counting from 1. */
  position: number;
  /** The number of items. */
  count: number;
  /** The text screen readers read for the position, such as 「第 2 首，共 5 首」. */
  valueText: string;
  /**
   * - `bar`: a thin bar that fills up, such as for the songs of a playlist. Show ServiceCounter with it.
   * - `segments`: a thicker segment per item, such as for the sections of a song. Only the item on view is gold.
   * @default 'bar'
   */
  variant?: "bar" | "segments";
}>;

/** The position of the item on view in service mode, such as the song in a playlist. */
export function ServiceProgress({
  position,
  count,
  valueText,
  variant = "bar",
  ...props
}: ServiceProgressProps) {
  return (
    <ProgressBar
      {...props}
      value={position}
      minValue={0}
      maxValue={count}
      valueLabel={valueText}
      className="selah-service-progress"
      data-variant={variant}
    >
      <span aria-hidden className="selah-service-progress-segments">
        {Array.from({ length: count }, (_, index) => (
          <span
            key={index}
            className="selah-service-progress-segment"
            data-filled={index < position || undefined}
            data-current={index + 1 === position || undefined}
          />
        ))}
      </span>
    </ProgressBar>
  );
}

export type ServiceCounterProps = Pick<
  ServiceProgressProps,
  "position" | "count"
>;

/** The position as "2 / 5", such as between the previous and next Buttons. ServiceProgress reads it to a screen reader. */
export function ServiceCounter({ position, count }: ServiceCounterProps) {
  return (
    <span aria-hidden className="selah-service-counter">
      <b className="selah-service-counter-position">{position}</b> / {count}
    </span>
  );
}
