import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export const maxZoom = 5;

type GetArea = () => HTMLElement | null;
type Point = Readonly<{ x: number; y: number }>;
type Touches = Readonly<{
  touches: ArrayLike<Readonly<{ clientX: number; clientY: number }>>;
}>;

// The pages beside the one on view are inert.
const pageOnView = "[role=tabpanel]:not([inert])";

/** Keeps the place of the page at `point`, or at the middle of the reader, under it. Returns what scrolls it back. */
const holdPlace = (getArea: GetArea, point?: Point): (() => void) | null => {
  const panel = getArea()?.querySelector(pageOnView);
  const sheet = panel?.querySelector("canvas")?.parentElement;
  if (!panel || !sheet) return null;
  const view = panel.getBoundingClientRect();
  const { x, y } = point ?? {
    x: view.left + view.width / 2,
    y: view.top + view.height / 2,
  };
  const before = sheet.getBoundingClientRect();
  if (before.width === 0) return null;
  return () => {
    const after = sheet.getBoundingClientRect();
    const scale = after.width / before.width;
    panel.scrollLeft += after.left + (x - before.left) * scale - x;
    panel.scrollTop += after.top + (y - before.top) * scale - y;
  };
};

const pinchOf = ({ touches }: Touches) => {
  const [first, second] = Array.from(touches);
  if (!first || !second || touches.length !== 2) return null;
  return {
    distance: Math.hypot(
      first.clientX - second.clientX,
      first.clientY - second.clientY,
    ),
    center: {
      x: (first.clientX + second.clientX) / 2,
      y: (first.clientY + second.clientY) / 2,
    },
  };
};

type Preventable = Readonly<{ preventDefault: () => void }>;

/** The zoom of the page in the area, where 1 fits the whole page. Two fingers and the trackpad zoom only the page. */
export const useScoreZoom = (getArea: GetArea) => {
  const [zoom, setZoom] = useState(1);
  const scrollBack = useRef<(() => void) | null>(null);
  const pinch = useRef<Readonly<{ distance: number; zoom: number }>>(null);

  const zoomTo = (next: number, point?: Point) => {
    scrollBack.current = holdPlace(getArea, point);
    setZoom(Math.min(Math.max(next, 1), maxZoom));
  };
  useLayoutEffect(() => {
    scrollBack.current?.();
    scrollBack.current = null;
  }, [zoom]);

  // shortcut: Safari on a Mac sends its own gesture events for the trackpad, so a pinch there zooms the whole page;
  // handle them when members use it.
  const onWheel = useEffectEvent(
    (
      event: Preventable &
        Readonly<{
          ctrlKey: boolean;
          deltaY: number;
          clientX: number;
          clientY: number;
        }>,
    ) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      zoomTo(zoom * Math.exp(-event.deltaY / 100), {
        x: event.clientX,
        y: event.clientY,
      });
    },
  );
  const onTouches = useEffectEvent((event: Touches) => {
    const started = pinchOf(event);
    pinch.current = started && { distance: started.distance, zoom };
  });
  const onTouchMove = useEffectEvent((event: Preventable & Touches) => {
    const moved = pinchOf(event);
    if (moved === null || pinch.current === null) return;
    event.preventDefault();
    zoomTo(
      (pinch.current.zoom * moved.distance) / pinch.current.distance,
      moved.center,
    );
  });

  useEffect(() => {
    const element = getArea();
    const listening = new AbortController();
    // React listens passively, which cannot stop the browser from zooming the whole page.
    const options = { passive: false, signal: listening.signal };
    element?.addEventListener("wheel", onWheel, options);
    element?.addEventListener("touchstart", onTouches, options);
    element?.addEventListener("touchend", onTouches, options);
    element?.addEventListener("touchmove", onTouchMove, options);
    return () => listening.abort();
  }, [getArea]);

  return { zoom, zoomTo: (next: number) => zoomTo(next) };
};

const steps: Readonly<Record<string, 1 | -1>> = {
  PageDown: 1,
  PageUp: -1,
  ArrowRight: 1,
  ArrowLeft: -1,
};

/**
 * Turns the page with the keys. On a zoomed page, the arrow keys pan it. On the whole screen, the keys work wherever
 * the focus is, and the space bar also turns the page.
 */
export const usePageKeys = (
  getArea: GetArea,
  index: number,
  onTurn: (step: 1 | -1) => void,
  {
    isZoomed = false,
    isWholeScreen = false,
  }: Readonly<{ isZoomed?: boolean; isWholeScreen?: boolean }>,
) => {
  const isTurnedByKey = useRef(false);
  // The page that had the focus is inert once another is on view.
  useEffect(() => {
    if (isTurnedByKey.current)
      getArea()
        ?.querySelector<HTMLElement>(pageOnView)
        ?.focus({ preventScroll: true });
    isTurnedByKey.current = false;
  }, [getArea, index]);

  const onKeyDown = useEffectEvent(
    (
      event: Preventable &
        Readonly<{
          key: string;
          altKey: boolean;
          ctrlKey: boolean;
          metaKey: boolean;
          defaultPrevented: boolean;
        }>,
    ) => {
      const step = isWholeScreen && event.key === " " ? 1 : steps[event.key];
      // A button takes the space bar, and an open menu the arrow keys.
      if (step === undefined || event.defaultPrevented) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (isZoomed && event.key.startsWith("Arrow")) return;
      event.preventDefault();
      isTurnedByKey.current = true;
      onTurn(step);
    },
  );
  useEffect(() => {
    const listening = new AbortController();
    const target = isWholeScreen ? document.documentElement : getArea();
    target?.addEventListener("keydown", onKeyDown, {
      signal: listening.signal,
    });
    return () => listening.abort();
  }, [getArea, isWholeScreen]);
};
