import type { Content } from "@selah/ui/content";
import { type ReactElement, useEffect, useState } from "react";

export type ServiceChromeProps = Readonly<{
  /** The title of the song on view. */
  title: string;
  /** The line above the title, such as 「服事模式 · 和弦譜」. */
  eyebrow?: string;
  /** The line below the title, such as the key, the time signature and the tempo. A `<b>` in it is gold. */
  subtitle?: Content;
  /**
   * - `center`: the title is in the middle of the screen. On a narrow or upright screen it takes a row of its own.
   * - `start`: the title follows the Buttons before it, such as for a single version.
   * @default 'center'
   */
  titleAlign?: "center" | "start";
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

/**
 * The frame of service mode: a bar at the top with the title and a bar at the bottom, both over the lyrics or the score,
 * which fade out under them. Only the controls of a bar take taps. Give the content room at its top and bottom, so that
 * the member can scroll its first and last lines out from under the bars.
 * The bars hide after 4 seconds without a key press, a tap or a mouse move, and show again on the next one. Give the
 * container a height.
 *
 * The bars come before and after the content in the DOM, so the focus order follows the screen from top to bottom. A
 * hidden bar stays focusable and in the accessibility tree, so a keyboard or screen reader user never loses focus.
 */
export function ServiceChrome({
  title,
  eyebrow,
  subtitle,
  titleAlign = "center",
  start,
  end,
  footer,
  children,
}: ServiceChromeProps) {
  const idle = useIdle(HIDE_AFTER_MS);
  return (
    <div className="selah-service-chrome" data-idle={idle || undefined}>
      <div
        className="selah-service-chrome-header"
        data-title-align={titleAlign}
      >
        <div className="selah-service-chrome-start">{start}</div>
        <div className="selah-service-chrome-heading">
          {eyebrow === undefined ? null : (
            <p className="selah-service-chrome-eyebrow">{eyebrow}</p>
          )}
          <h1 className="selah-service-chrome-title">{title}</h1>
          {subtitle === undefined ? null : (
            <p className="selah-service-chrome-subtitle">{subtitle}</p>
          )}
        </div>
        <div className="selah-service-chrome-end">{end}</div>
      </div>
      <div className="selah-service-chrome-content">{children}</div>
      {footer === undefined ? null : (
        <div className="selah-service-chrome-footer">{footer}</div>
      )}
    </div>
  );
}
