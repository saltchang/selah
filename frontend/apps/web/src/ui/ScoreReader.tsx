import { useLingui } from "@lingui/react";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import type {
  PageDrawing,
  ScoreDocument,
} from "@selah/core/application/scoreFile";
import { Button } from "@selah/ui/Button";
import { Icon } from "@selah/ui/Icon";
import { StateView } from "@selah/ui/StateView";
import { SwipePager } from "@selah/ui/SwipePager";
import { ZoomToolbar } from "@selah/ui/ZoomToolbar";
import { ChevronLeft, ChevronRight } from "@selah/ui/icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { errors } from "./errors";
import { maxZoom, usePageKeys, useScoreZoom } from "./useScoreZoom";

type Score = ScoreDocument<HTMLCanvasElement>;

/** Opens a score file to draw its pages. */
export type ReadScoreFile = (fileId: string) => Promise<Result<Score>>;

// A slider or a pinch changes the width many times a second, so a drawn page waits for the last one.
const REDRAW_DELAY_MS = 150;

const messages = {
  reading: /*i18n*/ {
    id: "library.scoreFiles.reading",
    message: "Opening the score file…",
  },
  page: /*i18n*/ { id: "library.scoreFiles.page", message: "Page {page}" },
  pageOf: /*i18n*/ {
    id: "library.score.pageOf",
    message: "Page {page} of {count}",
  },
  pages: /*i18n*/ { id: "library.score.pages", message: "Pages" },
  previous: /*i18n*/ { id: "library.score.previous", message: "Previous page" },
  next: /*i18n*/ { id: "library.score.next", message: "Next page" },
  zoom: /*i18n*/ { id: "library.score.zoom", message: "Zoom" },
  fitWidth: /*i18n*/ { id: "library.score.fitWidth", message: "Fit width" },
  fitPage: /*i18n*/ { id: "library.score.fitPage", message: "Fit page" },
  notDrawn: /*i18n*/ {
    id: "library.score.notDrawn",
    message: "selah cannot draw this page.",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
};

type Opened = Readonly<{ score: Score | null; failure: AppErrorKind | null }>;

const unopened: Opened = { score: null, failure: null };

/** The open score file, which closes when the reader leaves the screen. */
const useScore = (read: ReadScoreFile, fileId: string) => {
  const [opened, setOpened] = useState(unopened);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let score: Score | null = null;
    let hasLeft = false;
    const open = async () => {
      const result = await read(fileId);
      if (hasLeft) {
        if (result.ok) result.value.close();
        return;
      }
      if (result.ok) score = result.value;
      setOpened({ score, failure: result.ok ? null : result.error.kind });
    };
    void open();
    return () => {
      hasLeft = true;
      score?.close();
    };
  }, [read, fileId, attempt]);
  const retry = () => {
    setOpened(unopened);
    setAttempt((count) => count + 1);
  };
  return { ...opened, retry };
};

type Size = Readonly<{ width: number; height: number }>;

/** Draws the page at `index` as wide as `width`, and stretches the last drawing until the next one is ready. */
function ScorePage({
  score,
  index,
  width,
}: Readonly<{ score: Score; index: number; width: number }>) {
  const { _ } = useLingui();
  const sheet = useRef<HTMLDivElement>(null);
  const [hasFailed, setFailed] = useState(false);
  const label = _({ ...messages.page, values: { page: index + 1 } });
  useEffect(() => {
    if (width === 0) return undefined;
    let drawing: PageDrawing<HTMLCanvasElement> | null = null;
    const draw = async () => {
      drawing = score.draw(index, Math.round(width * devicePixelRatio));
      try {
        const canvas = await drawing.drawn;
        if (canvas === null) return;
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", label);
        sheet.current?.replaceChildren(canvas);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    };
    const timer = setTimeout(
      () => void draw(),
      sheet.current?.hasChildNodes() ? REDRAW_DELAY_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      drawing?.cancel();
    };
  }, [score, index, width, label]);
  const size = score.pages[index];
  if (size === undefined) return null;
  return (
    <div className="flex min-h-full w-max min-w-full">
      <div className="m-auto">
        {hasFailed && <StateView state="error" title={_(messages.notDrawn)} />}
        <div className="relative bg-card">
          {/* Holds the size of the page, also while no drawing is there. */}
          <svg
            aria-hidden
            className="block"
            width={width}
            height={(width * size.height) / size.width}
          />
          {/* A redraw removes the canvas, and a touch that began on a removed element no longer reaches the reader. */}
          <div
            ref={sheet}
            className="pointer-events-none absolute inset-0 *:size-full"
          />
        </div>
      </div>
    </div>
  );
}

function PageButtons({
  index,
  count,
  onTurn,
}: Readonly<{
  index: number;
  count: number;
  onTurn: (step: 1 | -1) => void;
}>) {
  const { _ } = useLingui();
  const group = useRef<HTMLDivElement>(null);
  const wasPressed = useRef(false);
  // At the first or last page, the pressed button turns off and loses the focus.
  useEffect(() => {
    if (!wasPressed.current) return;
    wasPressed.current = false;
    if (group.current?.querySelector("button:enabled:focus")) return;
    group.current?.querySelector<HTMLElement>("button:enabled")?.focus();
  }, [index]);
  const turn = (step: 1 | -1) => {
    wasPressed.current = true;
    onTurn(step);
  };
  return (
    <div ref={group} className="flex items-center gap-1">
      <Button
        variant="icon"
        aria-label={_(messages.previous)}
        isDisabled={index === 0}
        onPress={() => turn(-1)}
      >
        <Icon icon={ChevronLeft} />
      </Button>
      <span className="text-fs-sm">
        {_({ ...messages.pageOf, values: { page: index + 1, count } })}
      </span>
      <Button
        variant="icon"
        aria-label={_(messages.next)}
        isDisabled={index === count - 1}
        onPress={() => turn(1)}
      >
        <Icon icon={ChevronRight} />
      </Button>
    </div>
  );
}

const useSize = (getArea: () => HTMLElement | null): Size => {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(
      ([entry]: readonly Readonly<{ contentRect: Size }>[]) => {
        if (entry) setSize(entry.contentRect);
      },
    );
    const element = getArea();
    if (element) observer.observe(element);
    return () => observer.disconnect();
  }, [getArea]);
  return size;
};

const fitOf = (area: Size, page: Size): number =>
  Math.floor(Math.min(area.width, (area.height * page.width) / page.height));

function Pages({ score }: Readonly<{ score: Score }>) {
  const { _ } = useLingui();
  const [index, setIndex] = useState(0);
  const count = score.pages.length;
  const turn = (step: 1 | -1) =>
    setIndex((shown) => Math.min(Math.max(shown + step, 0), count - 1));
  const area = useRef<HTMLDivElement>(null);
  const getArea = useCallback(() => area.current, []);
  const size = useSize(getArea);
  const { zoom, zoomTo } = useScoreZoom(getArea);
  usePageKeys(getArea, index, zoom > 1, turn);
  const fits = score.pages.map((page) => fitOf(size, page));
  const fit = fits[index] ?? 0;
  const items = score.pages.map((_page, position) => ({
    id: String(position + 1),
    position,
  }));
  return (
    <div className="flex h-svh flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageButtons index={index} count={count} onTurn={turn} />
        <ZoomToolbar
          label={_(messages.zoom)}
          zoom={zoom}
          onZoomChange={zoomTo}
          minZoom={1}
          maxZoom={maxZoom}
          fitWidthLabel={_(messages.fitWidth)}
          onFitWidth={() =>
            zoomTo(fit === 0 ? 1 : Math.floor(size.width) / fit)
          }
          fitPageLabel={_(messages.fitPage)}
          onFitPage={() => zoomTo(1)}
        />
      </div>
      <div
        ref={area}
        className="min-h-0 flex-1 touch-pan-x touch-pan-y bg-paper-soft"
      >
        <SwipePager
          aria-label={_(messages.pages)}
          items={items}
          index={index}
          onIndexChange={setIndex}
          pageLabel={(page, total) =>
            _({ ...messages.pageOf, values: { page, count: total } })
          }
          hasMarkers={false}
          isDisabled={zoom > 1}
        >
          {({ position }: Readonly<{ position: number }>) =>
            Math.abs(position - index) > 1 ? null : (
              <ScorePage
                score={score}
                index={position}
                width={(fits[position] ?? 0) * (position === index ? zoom : 1)}
              />
            )
          }
        </SwipePager>
      </div>
    </div>
  );
}

/** Shows the pages of a PDF score file one at a time, which the member turns, zooms and pans. */
export function ScoreReader({
  fileId,
  read,
}: Readonly<{ fileId: string; read: ReadScoreFile }>) {
  const { _ } = useLingui();
  const { score, failure, retry } = useScore(read, fileId);
  if (failure !== null)
    return (
      <StateView
        state="error"
        title={_(errors[failure])}
        action={
          <Button variant="secondary" onPress={retry}>
            {_(messages.retry)}
          </Button>
        }
      />
    );
  return score === null ? (
    <StateView state="loading" title={_(messages.reading)} />
  ) : (
    <Pages score={score} />
  );
}
