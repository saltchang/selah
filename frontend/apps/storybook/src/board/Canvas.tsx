import { ZoomToolbar } from "@selah/ui/ZoomToolbar";
import type { Content } from "@selah/ui/content";
import {
  createContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { Group } from "react-aria-components";

type View = Readonly<{ x: number; y: number; scale: number }>;
type Point = Readonly<{ x: number; y: number }>;
type Wheel = Readonly<
  Pick<
    ReactWheelEvent,
    "clientX" | "clientY" | "ctrlKey" | "deltaX" | "deltaY" | "metaKey"
  > & { preventDefault: () => void }
>;
type Drag = Readonly<{
  pointerId: number;
  buttons: number;
  movementX: number;
  movementY: number;
}>;

const MIN = 0.02;
const MAX = 4;
const PRESETS = [0.1, 0.25, 0.5, 1, 2, 4];
const ARROW_STEP = 80;
const ARROWS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: ARROW_STEP, y: 0 },
  ArrowRight: { x: -ARROW_STEP, y: 0 },
  ArrowUp: { x: 0, y: ARROW_STEP },
  ArrowDown: { x: 0, y: -ARROW_STEP },
};
// Component frames are numerous, so they load only from this zoom on, where a screen holds a few dozen of them.
const DETAIL = 0.25;

/** Whether the zoom is large enough to load the component frames. */
export const DetailContext = createContext(false);

const zoomAt = (view: View, next: number, at: Point): View => {
  const scale = Math.min(MAX, Math.max(MIN, next));
  const ratio = scale / view.scale;
  return {
    scale,
    x: at.x - (at.x - view.x) * ratio,
    y: at.y - (at.y - view.y) * ratio,
  };
};

const panBy = (view: View, by: Point): View => ({
  ...view,
  x: view.x + by.x,
  y: view.y + by.y,
});

// Ctrl or ⌘ with the wheel zooms, as a trackpad pinch does; the wheel alone pans.
const wheelView = (view: View, wheel: Wheel, origin: Point): View =>
  wheel.ctrlKey || wheel.metaKey
    ? zoomAt(view, view.scale * Math.exp(-wheel.deltaY * 0.004), {
        x: wheel.clientX - origin.x,
        y: wheel.clientY - origin.y,
      })
    : panBy(view, { x: -wheel.deltaX, y: -wheel.deltaY });

const usePanZoom = () => {
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 0.1 });

  const fit = useCallback((wholeCanvas: boolean) => {
    if (viewport.current === null || canvas.current === null) return;
    const width = viewport.current.clientWidth / canvas.current.offsetWidth;
    const height = viewport.current.clientHeight / canvas.current.offsetHeight;
    const scale = wholeCanvas ? Math.min(width, height) : width;
    setView({ x: 0, y: 0, scale: Math.max(MIN, scale) });
  }, []);

  useEffect(() => {
    fit(false);
    const element = viewport.current;
    const onWheel = (wheel: Wheel) => {
      wheel.preventDefault();
      const origin = element?.getBoundingClientRect() ?? { x: 0, y: 0 };
      setView((current) => wheelView(current, wheel, origin));
    };
    // React adds its wheel listener as passive, which cannot stop the browser's own zoom.
    element?.addEventListener("wheel", onWheel, { passive: false });
    return () => element?.removeEventListener("wheel", onWheel);
  }, [fit]);

  const zoomTo = (scale: number) => {
    const { clientWidth = 0, clientHeight = 0 } = viewport.current ?? {};
    const center = { x: clientWidth / 2, y: clientHeight / 2 };
    setView((current) => zoomAt(current, scale, center));
  };
  const pan = {
    onPointerDown: ({ pointerId }: Drag) =>
      viewport.current?.setPointerCapture(pointerId),
    onPointerMove: ({ buttons, movementX: x, movementY: y }: Drag) => {
      if (buttons !== 0) setView((current) => panBy(current, { x, y }));
    },
    onKeyDown: ({ key }: Readonly<{ key: string }>) => {
      const by = ARROWS[key];
      if (by !== undefined) setView((current) => panBy(current, by));
    },
  };
  return { viewport, canvas, view, fit, zoomTo, pan };
};

/** A surface to pan and zoom. It never scrolls, so a story that takes the focus in its iframe does not move it. */
export function Canvas({
  children,
  tools,
}: Readonly<{ children: Content; tools: Content }>) {
  const { viewport, canvas, view, fit, zoomTo, pan } = usePanZoom();
  return (
    <div className="relative h-dvh overflow-clip bg-paper-soft font-sans text-ink">
      <Group
        ref={viewport}
        aria-label="畫布：方向鍵、滾輪或拖曳平移，Ctrl 或 ⌘ 加滾輪縮放"
        tabIndex={0}
        className="absolute inset-0 cursor-grab touch-none overflow-clip outline-focus select-none focus-visible:outline-2 focus-visible:-outline-offset-2 active:cursor-grabbing"
        {...pan}
      >
        {/* No will-change: with it, Chromium scales one bitmap and the text of a zoomed frame is blurred. */}
        <div
          ref={canvas}
          className="absolute top-0 left-0 w-max origin-top-left"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          }}
        >
          <DetailContext value={view.scale >= DETAIL}>{children}</DetailContext>
        </div>
      </Group>
      <div className="absolute top-3 right-3 flex flex-col items-end gap-2">
        <ZoomToolbar
          label="縮放"
          zoom={view.scale}
          onZoomChange={zoomTo}
          fitWidthLabel="符合寬度"
          onFitWidth={() => fit(false)}
          fitPageLabel="顯示整張畫布"
          onFitPage={() => fit(true)}
          minZoom={MIN}
          maxZoom={MAX}
          presets={PRESETS}
        />
        {tools}
      </div>
    </div>
  );
}
