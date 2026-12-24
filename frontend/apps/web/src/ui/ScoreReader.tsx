import { useLingui } from "@lingui/react";
import type { ScoreFileSource } from "@selah/core/application/offline";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import type {
  PageDrawing,
  ScoreDocument,
} from "@selah/core/application/scoreFile";
import type { ScoreFile } from "@selah/core/domain/scoreFile";
import { Button, type ButtonProps } from "@selah/ui/Button";
import { Icon } from "@selah/ui/Icon";
import { StateView } from "@selah/ui/StateView";
import { SwipePager } from "@selah/ui/SwipePager";
import { ZoomToolbar } from "@selah/ui/ZoomToolbar";
import { ChevronLeft, ChevronRight, Maximize } from "@selah/ui/icons";
import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { errors } from "./errors";
import { maxZoom, usePageKeys, useScoreZoom } from "./useScoreZoom";

export type Score = ScoreDocument<HTMLCanvasElement>;

/** Opens a score file to draw its pages. */
export type ReadScoreFile = (
  fileId: string,
  first?: ScoreFileSource,
) => Promise<Result<Score>>;

// A slider or a pinch changes the width many times a second, so a drawn page waits for the last one.
const REDRAW_DELAY_MS = 150;

export const pageMessages = {
  pageOf: /*i18n*/ {
    id: "library.score.pageOf",
    message: "Page {page} of {count}",
  },
  pages: /*i18n*/ { id: "library.score.pages", message: "Pages" },
};

const messages = {
  reading: /*i18n*/ {
    id: "library.scoreFiles.reading",
    message: "Opening the score file…",
  },
  page: /*i18n*/ { id: "library.scoreFiles.page", message: "Page {page}" },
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
  start: /*i18n*/ { id: "library.service.title", message: "Service mode" },
};

type Opened = Readonly<{
  /** The file that was opened. */
  file: string | null;
  score: Score | null;
  failure: AppErrorKind | null;
}>;

const unopened: Opened = { file: null, score: null, failure: null };

/** The open score file, which closes when another one opens or the reader leaves the screen. */
export const useScore = (read: ReadScoreFile, scoreFile?: ScoreFile) => {
  const [opened, setOpened] = useState(unopened);
  const [attempt, setAttempt] = useState(0);
  const readFile = useEffectEvent(read);
  const fileId = scoreFile?.id;
  // A new file keeps the ID of the one it replaces.
  const file = scoreFile ? `${scoreFile.id} ${scoreFile.size}` : null;
  useEffect(() => {
    if (fileId === undefined) return undefined;
    let score: Score | null = null;
    let hasLeft = false;
    const open = async () => {
      const result = await readFile(fileId);
      if (hasLeft) {
        if (result.ok) result.value.close();
        return;
      }
      if (result.ok) score = result.value;
      setOpened({
        file,
        score,
        failure: result.ok ? null : result.error.kind,
      });
    };
    void open();
    return () => {
      hasLeft = true;
      score?.close();
    };
  }, [fileId, file, attempt]);
  const retry = () => {
    setOpened(unopened);
    setAttempt((count) => count + 1);
  };
  const { score, failure } = opened.file === file ? opened : unopened;
  return { score, failure, retry };
};

type Size = Readonly<{ width: number; height: number }>;

/** Draws the page at `index` as wide as `width`, and stretches the last drawing until the next one is ready. */
const ScorePage = memo(function ScorePage({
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
});

/** The previous and next Buttons, with the place in the score between them. */
export function PageButtons({
  index,
  count,
  onTurn,
  variant,
  children,
}: Readonly<{
  index: number;
  count: number;
  onTurn: (step: 1 | -1) => void;
  variant: ButtonProps["variant"];
  children: Readonly<ReactElement>;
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
        variant={variant}
        aria-label={_(messages.previous)}
        isDisabled={index === 0}
        onPress={() => turn(-1)}
      >
        <Icon icon={ChevronLeft} />
      </Button>
      {children}
      <Button
        variant={variant}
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

/** The width at which each page fits the area. */
export const useFits = (getArea: () => HTMLElement | null, score: Score) => {
  const size = useSize(getArea);
  return { size, fits: score.pages.map((page) => fitOf(size, page)) };
};

/** The index of the page that a turn shows, which stays on the first or last page. */
export const turned = (score: Score, index: number, step: 1 | -1): number =>
  Math.min(Math.max(index + step, 0), score.pages.length - 1);

/** The page on view, with the pages beside it already drawn. */
export function ScorePager({
  score,
  index,
  onIndexChange,
  widths,
  ...props
}: Readonly<{
  score: Score;
  index: number;
  onIndexChange: (index: number) => void;
  /** The width to draw each page at. */
  widths: readonly number[];
  isDisabled?: boolean;
  isInstant?: boolean;
}>) {
  const { _ } = useLingui();
  return (
    <SwipePager
      {...props}
      aria-label={_(pageMessages.pages)}
      items={score.pages.map((_page, position) => ({
        id: String(position + 1),
        position,
      }))}
      index={index}
      onIndexChange={onIndexChange}
      pageLabel={(page, count) =>
        _({ ...pageMessages.pageOf, values: { page, count } })
      }
      hasMarkers={false}
    >
      {({ position }: Readonly<{ position: number }>) =>
        Math.abs(position - index) > 1 ? null : (
          <ScorePage
            score={score}
            index={position}
            width={widths[position] ?? 0}
          />
        )
      }
    </SwipePager>
  );
}

type Start = Readonly<{
  /** The page to open the score on, counting from 1. */
  startPage: number;
  /** Starts service mode on the page on view, counting from 1. */
  onStartService: (page: number) => void;
}>;

function Pages({
  score,
  startPage,
  onStartService,
}: Readonly<{ score: Score }> & Start) {
  const { _ } = useLingui();
  const count = score.pages.length;
  const [index, setIndex] = useState(Math.min(startPage, count) - 1);
  const turn = (step: 1 | -1) => setIndex(turned(score, index, step));
  const area = useRef<HTMLDivElement>(null);
  const getArea = useCallback(() => area.current, []);
  const { size, fits } = useFits(getArea, score);
  const { zoom, zoomTo } = useScoreZoom(getArea);
  usePageKeys(getArea, index, turn, { isZoomed: zoom > 1 });
  const fit = fits[index] ?? 0;
  return (
    <div className="flex h-svh flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageButtons variant="icon" index={index} count={count} onTurn={turn}>
          <span className="text-fs-sm">
            {_({ ...pageMessages.pageOf, values: { page: index + 1, count } })}
          </span>
        </PageButtons>
        <Button variant="secondary" onPress={() => onStartService(index + 1)}>
          <>
            <Icon icon={Maximize} />
            {_(messages.start)}
          </>
        </Button>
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
        <ScorePager
          score={score}
          index={index}
          onIndexChange={setIndex}
          widths={fits.map((width, position) =>
            position === index ? width * zoom : width,
          )}
          isDisabled={zoom > 1}
        />
      </div>
    </div>
  );
}

/** What the screen shows while it has no score: that the file opens, or why it could not open. */
export function NoScore({
  failure,
  onRetry,
}: Readonly<{ failure: AppErrorKind | null; onRetry: () => void }>) {
  const { _ } = useLingui();
  if (failure === null)
    return <StateView state="loading" title={_(messages.reading)} />;
  return (
    <StateView
      state="error"
      title={_(errors[failure])}
      action={
        <Button variant="secondary" onPress={onRetry}>
          {_(messages.retry)}
        </Button>
      }
    />
  );
}

/** Shows the pages of a PDF score file one at a time, which the member turns, zooms and pans. */
export function ScoreReader({
  file,
  read,
  ...start
}: Readonly<{ file: ScoreFile; read: ReadScoreFile }> & Start) {
  const { score, failure, retry } = useScore(read, file);
  return score === null ? (
    <NoScore failure={failure} onRetry={retry} />
  ) : (
    <Pages score={score} {...start} />
  );
}
