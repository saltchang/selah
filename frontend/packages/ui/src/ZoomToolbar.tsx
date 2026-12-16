import { Maximize, MoveHorizontal } from "lucide-react";
import { Group, useLocale } from "react-aria-components";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { Menu, MenuItem, MenuTrigger } from "./Menu";
import { Slider } from "./Slider";

export type ZoomToolbarProps = Readonly<{
  /** The name of the toolbar and of its slider and preset menu, such as 「縮放」. */
  label: string;
  /** The zoom, where 1 is 100%. */
  zoom: number;
  /** Runs with the zoom the member sets with the slider or a preset. */
  onZoomChange: (zoom: number) => void;
  /** The label of the Button that fits the score to the width of the screen. */
  fitWidthLabel: string;
  onFitWidth: () => void;
  /** The label of the Button that fits a whole page of the score on the screen. */
  fitPageLabel: string;
  onFitPage: () => void;
  /** @default 0.5 */
  minZoom?: number;
  /** @default 5 */
  maxZoom?: number;
  /** The zooms of the preset menu. */
  presets?: readonly number[];
  isDisabled?: boolean;
}>;

const PRESETS: readonly number[] = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const STEP = 0.05;
const PERCENT = { style: "percent" } as const;

/** Zooms a score: fit to the width, fit a page, a slider and a menu of preset zooms. */
export function ZoomToolbar({
  label,
  zoom,
  onZoomChange,
  fitWidthLabel,
  onFitWidth,
  fitPageLabel,
  onFitPage,
  minZoom = 0.5,
  maxZoom = 5,
  presets = PRESETS,
  isDisabled = false,
}: ZoomToolbarProps) {
  const { locale } = useLocale();
  const percent = new Intl.NumberFormat(locale, PERCENT);
  const available = presets.filter(
    (value) => value >= minZoom && value <= maxZoom,
  );
  const preset = available.find((value) => value === zoom);
  return (
    <Group
      aria-label={label}
      className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-1 text-ink shadow-popover"
    >
      <Button
        variant="icon"
        aria-label={fitWidthLabel}
        onPress={onFitWidth}
        isDisabled={isDisabled}
      >
        <Icon icon={MoveHorizontal} />
      </Button>
      <Button
        variant="icon"
        aria-label={fitPageLabel}
        onPress={onFitPage}
        isDisabled={isDisabled}
      >
        <Icon icon={Maximize} />
      </Button>
      <Slider
        variant="compact"
        label={label}
        value={zoom}
        onChange={onZoomChange}
        minValue={minZoom}
        maxValue={maxZoom}
        step={STEP}
        formatOptions={PERCENT}
        isDisabled={isDisabled}
      />
      <MenuTrigger>
        <Button variant="ghost" isDisabled={isDisabled}>
          {percent.format(zoom)}
        </Button>
        <Menu
          aria-label={label}
          selectionMode="single"
          defaultSelectedKeys={preset === undefined ? [] : [String(preset)]}
          onAction={(id) => onZoomChange(Number(id))}
        >
          {available.map((value) => (
            <MenuItem key={value} id={String(value)}>
              {percent.format(value)}
            </MenuItem>
          ))}
        </Menu>
      </MenuTrigger>
    </Group>
  );
}
