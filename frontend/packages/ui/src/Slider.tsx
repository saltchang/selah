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
    <AriaSlider
      {...props}
      className={`grid max-w-full grid-cols-2 items-center gap-x-2 font-sans ${compact ? "w-32" : "w-64"}`}
    >
      <Label
        className={compact ? "sr-only" : "text-fs-xs font-medium text-ink-soft"}
      >
        {label}
      </Label>
      {compact ? null : (
        <SliderOutput className="justify-self-end font-mono text-fs-xs text-ink-mute" />
      )}
      <SliderTrack className="relative col-span-2 flex h-hit-min items-center disabled:opacity-50">
        <div className="relative h-1.5 w-full rounded-full bg-ink-faint forced-colors:bg-[ButtonBorder]">
          <SliderFill className="h-full rounded-full bg-primary forced-colors:bg-[Highlight]" />
        </div>
        <SliderThumb className="group/thumb top-1/2 flex size-hit-min items-center justify-center">
          <span className="size-5 rounded-full border-2 border-primary bg-card outline-focus outline-offset-2 transition group-hover/thumb:border-4 group-dragging/thumb:bg-primary group-focus-visible/thumb:outline-2 forced-colors:border-[Highlight] forced-colors:outline-[Highlight]" />
        </SliderThumb>
      </SliderTrack>
    </AriaSlider>
  );
}
