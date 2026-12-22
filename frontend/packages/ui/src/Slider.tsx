// Based on starters/tailwind/src/Slider.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, a monospace value, and a thumb with a 44 px hit target around a 20 px dot whose border
// thickens on hover; one value and horizontal only; when disabled, only the track fades, so the label keeps its
// contrast; a compact variant for toolbars; no className or style.
import {
  Label,
  Slider as AriaSlider,
  SliderFill,
  type SliderProps as AriaSliderProps,
  SliderOutput,
  SliderThumb,
  SliderTrack,
} from "react-aria-components";

export type SliderProps = Omit<
  AriaSliderProps<number>,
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
  }>;

export function Slider({
  label,
  variant = "default",
  ...props
}: Readonly<SliderProps>) {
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
        <div className="selah-slider-rail">
          <SliderFill className="selah-slider-fill" />
        </div>
        <SliderThumb className="selah-slider-thumb">
          <span className="selah-slider-dot" />
        </SliderThumb>
      </SliderTrack>
    </AriaSlider>
  );
}
