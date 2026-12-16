import { type ReactElement, useEffect, useState } from "react";

export type ServiceChromeProps = Readonly<{
  /** The title of the song on view. */
  title: string;
  /** The line above the title, such as 「服事模式 · 和弦譜」. */
  eyebrow?: string;
  /** The line below the title, such as the key, the time signature and the tempo. */
  subtitle?: string;
  /** The Buttons before the title, such as the one that leaves service mode. */
  start?: Readonly<ReactElement>;
  /** The Buttons after the title, such as the format and the theme. */
  end?: Readonly<ReactElement>;
  /** The bar at the bottom, such as the previous and next Buttons and the ServiceProgress. */
  footer?: Readonly<ReactElement>;
  /** The lyrics or the score, which fill the screen under the bars. */
  children: Readonly<ReactElement>;
}>;

// How long the bars stay after the member's last key press, tap or mouse move.
const HIDE_AFTER_MS = 4000;

type WakeEvent = Readonly<{ type: string; pointerType?: string }>;

// A touch that scrolls the lyrics also moves the pointer, so only a mouse move shows the bars.
const wakes = ({ type, pointerType }: WakeEvent): boolean =>
  type !== "pointermove" || pointerType === "mouse";

const WAKE_EVENTS = ["keydown", "pointerdown", "pointermove"] as const;

/** Whether the member has not pressed a key, tapped or moved the mouse for `ms` milliseconds. */
const useIdle = (ms: number): boolean => {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer = setTimeout(() => setIdle(true), ms);
    const wake = (event: WakeEvent) => {
      if (!wakes(event)) return;
      clearTimeout(timer);
      setIdle(false);
      timer = setTimeout(() => setIdle(true), ms);
    };
    WAKE_EVENTS.forEach((type) =>
      window.addEventListener(type, wake, { capture: true, passive: true }),
    );
    return () => {
      clearTimeout(timer);
      WAKE_EVENTS.forEach((type) =>
        window.removeEventListener(type, wake, { capture: true }),
      );
    };
  }, [ms]);
  return idle;
};

// The bars come before and after the content in the DOM, so the focus order follows the screen from top to bottom.
// A hidden bar stays focusable and in the accessibility tree, so a keyboard or screen reader user never loses focus.
const bar = (hidden: boolean): string =>
  `flex px-4 transition-opacity duration-base ${hidden ? "opacity-0 pointer-events-none" : ""}`;

// The top bar's padding fades the lyrics under it but lets taps through to them; only the bar's controls take taps.
const overlay = (hidden: boolean): string =>
  `pointer-events-none absolute inset-x-0 top-0 z-10 ${hidden ? "" : "*:pointer-events-auto"}`;

/**
 * The frame of service mode: a bar at the top with the title over the lyrics or the score, and a bar at the bottom
 * under them, which keeps its space when hidden so that it never covers the content's own controls.
 * The bars hide after 4 seconds without a key press, a tap or a mouse move, and show again on the next one. Give the
 * container a height.
 */
export function ServiceChrome({
  title,
  eyebrow,
  subtitle,
  start,
  end,
  footer,
  children,
}: ServiceChromeProps) {
  const hidden = useIdle(HIDE_AFTER_MS);
  return (
    <div className="relative isolate flex size-full flex-col overflow-hidden bg-paper font-sans text-ink">
      <div
        className={`${bar(hidden)} ${overlay(hidden)} items-center gap-3 bg-linear-to-b from-paper from-40% to-transparent pt-4 pb-12`}
      >
        {start}
        <div className="min-w-0 flex-1 text-center">
          {eyebrow === undefined ? null : (
            <p className="text-fs-3xs tracking-widest text-ink-mute uppercase">
              {eyebrow}
            </p>
          )}
          <h1 className="truncate text-fs-lg font-medium">{title}</h1>
          {subtitle === undefined ? null : (
            <p className="font-mono text-fs-3xs text-ink-mute">{subtitle}</p>
          )}
        </div>
        {end}
      </div>
      <div className="min-h-0 flex-1">{children}</div>
      {footer === undefined ? null : (
        <div className={`${bar(hidden)} flex-col gap-2 pt-2 pb-4`}>
          {footer}
        </div>
      )}
    </div>
  );
}
