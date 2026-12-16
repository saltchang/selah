// Based on starters/tailwind/src/ProgressBar.tsx of adobe/react-spectrum, Apache-2.0 (see @selah/ui's NOTICE.md).
// Changed: one segment per item instead of a bar whose width a style prop sets, and the position as a counter; design
// tokens only; no indeterminate state, className or style.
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
}>;

/** The position of the item on view in service mode, such as the song in a playlist, and the number of items. */
export function ServiceProgress({
  position,
  count,
  valueText,
  ...props
}: ServiceProgressProps) {
  return (
    <ProgressBar
      {...props}
      value={position}
      minValue={0}
      maxValue={count}
      valueLabel={valueText}
      className="flex w-full items-center gap-3 font-mono text-fs-2xs text-ink-mute"
    >
      <span aria-hidden className="flex h-1 flex-1 gap-0.5">
        {Array.from({ length: count }, (_, index) => (
          <span
            key={index}
            className={`flex-1 rounded-full ${index < position ? "bg-gold forced-colors:bg-[Highlight]" : "bg-line forced-colors:bg-[GrayText]"}`}
          />
        ))}
      </span>
      <span aria-hidden className="shrink-0">
        <b className="font-medium text-ink">{position}</b> / {count}
      </span>
    </ProgressBar>
  );
}
