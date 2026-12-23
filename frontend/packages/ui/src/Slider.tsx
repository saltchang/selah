// Based on starters/tailwind/src/Slider.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, a monospace value, and a thumb with a 44 px hit target around a 20 px dot whose border
// thickens on hover; one value or a range, horizontal only; when disabled, only the track fades, so the label keeps
// its contrast; a compact variant for toolbars; no className or style.
import {
  Label,
  Slider as AriaSlider,
  SliderFill,
  type SliderProps as AriaSliderProps,
  SliderOutput,
  SliderThumb,
  SliderTrack,
} from "react-aria-components";

export type SliderProps<T extends number | number[] = number> = Omit<
  AriaSliderProps<T>,
  "className" | "style" | "children" | "orientation" | "formatOptions"
> &
  Readonly<{
    label: string;
    /** How the value shows and screen readers read it, such as `{ style: "percent" }`. */
    formatOptions?: Readonly<Intl.NumberFormatOptions>;
    /**
     * - `default`: the label and the value above the track.
     * - `compact`: a narrower track alone, for a toolbar. Screen readers still read the label.
     * @default 'default'
     */
    variant?: "default" | "compact";
    /** The names of the two thumbs of a range for screen readers, such as "Slowest" and "Fastest". */
    thumbLabels?: readonly [string, string];
  }>;

type TrackRenderProps = Readonly<{
  state: Readonly<{
    values: readonly number[];
    getThumbPercent: (index: number) => number;
  }>;
}>;

/** Picks a number, or a range when the value is a list of two numbers. */
export function Slider<T extends number | number[] = number>({
  label,
  variant = "default",
  thumbLabels,
  ...props
}: Readonly<SliderProps<T>>) {
  const compact = variant === "compact";
  return (
    <AriaSlider {...props} className="selah-slider" data-variant={variant}>
      <Label
        className={compact ? "selah-visually-hidden" : "selah-slider-label"}
      >
        {label}
      </Label>
      {compact ? null : <SliderOutput className="selah-slider-value" />}
      <SliderTrack className="selah-slider-track">
        {({ state }: TrackRenderProps) => (
          <>
            <div className="selah-slider-rail">
              <SliderFill className="selah-slider-fill" />
            </div>
            {state.values.map((_, index) => (
              <SliderThumb
                key={index}
                index={index}
                aria-label={thumbLabels?.[index]}
                className="selah-slider-thumb"
                // Where the two thumbs meet at the end of the track, only the first one can move.
                data-raised={
                  (index === 0 && state.getThumbPercent(0) > 0.5) || undefined
                }
              >
                <span className="selah-slider-dot" />
              </SliderThumb>
            ))}
          </>
        )}
      </SliderTrack>
    </AriaSlider>
  );
}
