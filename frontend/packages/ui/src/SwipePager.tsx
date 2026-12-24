import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Key, Tab, TabList, TabPanel, Tabs } from "react-aria-components";

export type SwipePagerProps<Item extends Readonly<{ id: string }>> = Readonly<{
  /** The name of the list of page markers, such as 「歌單」. */
  "aria-label": string;
  /** The items, one per page. */
  items: readonly Item[];
  /** The index of the item on view, counting from 0. */
  index: number;
  /** Runs with the index of the item the member swipes to or picks with the page markers. */
  onIndexChange: (index: number) => void;
  /**
   * The name of a page and its marker, such as 「第 2 首，共 5 首」, which screen readers read when the page comes into
   * view. `position` counts from 1.
   */
  pageLabel: (position: number, count: number) => string;
  /** Renders the content of an item's page. */
  children: (item: Item) => ReactNode;
  /** Keeps the item on view: the markers take no press and the pages do not scroll. */
  isDisabled?: boolean;
  /**
   * Shows the row of page markers. Without it, the screen gives the member its own previous and next Buttons.
   * @default true
   */
  hasMarkers?: boolean;
  /**
   * Shows another page at once when `index` changes, instead of scrolling to it.
   * @default false
   */
  isInstant?: boolean;
}>;

type Track = Readonly<{ scrollLeft: number; clientWidth: number }>;

const indexOf = ({ scrollLeft, clientWidth }: Track): number =>
  clientWidth === 0 ? 0 : Math.round(scrollLeft / clientWidth);

// Safari before 26.2 has no scrollend event, so the pager settles after scroll events stop for this long.
const SETTLE_MS = 120;
const HAS_SCROLLEND = typeof window !== "undefined" && "onscrollend" in window;

type Pager = Readonly<{
  index: number;
  count: number;
  isDisabled: boolean;
  isInstant: boolean;
  pageLabel: (position: number, count: number) => string;
  onIndexChange: (index: number) => void;
}>;

/** The track of the pages: it scrolls to `index`, and reports the page that a swipe or the arrow keys settle on. */
const useTrack = ({
  index,
  count,
  isDisabled,
  isInstant,
  pageLabel,
  onIndexChange,
}: Pager) => {
  const track = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");
  // React Aria makes the pages that are not selected inert, so the page that had focus loses it when the index changes.
  const refocus = useRef<number | null>(null);
  const hasOpened = useRef(false);

  useEffect(() => {
    const element = track.current;
    if (element === null) return;
    if (refocus.current === index) {
      refocus.current = null;
      element
        .querySelector<HTMLElement>('[role="tabpanel"]:not([inert])')
        ?.focus({ preventScroll: true });
    }
    // The pager opens on its page without scrolling through the ones before it.
    const behavior = isInstant || !hasOpened.current ? "instant" : "auto";
    hasOpened.current = true;
    if (indexOf(element) === index) return;
    element.scrollTo({ left: index * element.clientWidth, behavior });
  }, [index, isInstant]);

  const settle = () => {
    const element = track.current;
    if (element === null) return;
    const current = indexOf(element);
    // overflow: hidden stops a swipe, but the arrow keys still scroll a focused page.
    if (isDisabled) {
      element.scrollTo({ left: index * element.clientWidth });
      return;
    }
    setMessage(pageLabel(current + 1, count));
    if (current === index) return;
    refocus.current = element.contains(document.activeElement) ? current : null;
    onIndexChange(current);
  };

  // A swipe that starts before the last one ends counts from the page it starts on.
  const settleEarly = () => {
    if (track.current !== null && indexOf(track.current) !== index) settle();
  };

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const settleLater = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(settle, SETTLE_MS);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  return {
    track,
    message,
    onTouchStart: settleEarly,
    onScrollEnd: HAS_SCROLLEND ? settle : undefined,
    onScroll: HAS_SCROLLEND ? undefined : settleLater,
  };
};

/**
 * Shows one item at a time, with an optional row of page markers under it. The member swipes left or right, or moves
 * along the markers with the arrow keys, to show the next or previous item. The pages scroll natively and snap, so the
 * browser runs the swipe; a change of `index`, such as from the screen's next Button, scrolls to that item. Give the
 * container a height.
 */
export function SwipePager<Item extends Readonly<{ id: string }>>({
  items,
  index,
  onIndexChange,
  pageLabel,
  children,
  isDisabled = false,
  hasMarkers = true,
  isInstant = false,
  ...props
}: SwipePagerProps<Item>) {
  const count = items.length;
  const { track, message, ...listeners } = useTrack({
    index,
    count,
    isDisabled,
    isInstant,
    pageLabel,
    onIndexChange,
  });

  const select = (key: Readonly<Key> | null) => {
    const next = items.findIndex(({ id }) => id === key);
    if (next !== -1) onIndexChange(next);
  };

  return (
    <Tabs
      selectedKey={items[index]?.id}
      onSelectionChange={select}
      isDisabled={isDisabled}
      className="selah-swipe-pager"
    >
      {/* The markers come first in the DOM, as React Aria needs their ids for the pages, and show under the pages.
          Hidden markers still name the pages. */}
      <div className="selah-swipe-pager-marker-row" hidden={!hasMarkers}>
        <TabList {...props} className="selah-swipe-pager-markers">
          {items.map((item, position) => (
            <Tab
              key={item.id}
              id={item.id}
              aria-label={pageLabel(position + 1, count)}
              className="selah-swipe-pager-marker"
            />
          ))}
        </TabList>
      </div>
      <div
        ref={track}
        {...listeners}
        className="selah-swipe-pager-track"
        data-disabled={isDisabled || undefined}
      >
        {items.map((item, position) => (
          <TabPanel
            key={item.id}
            id={item.id}
            shouldForceMount
            data-far={Math.abs(position - index) > 1 || undefined}
            className="selah-swipe-pager-page"
          >
            {children(item)}
          </TabPanel>
        ))}
      </div>
      <output className="selah-visually-hidden">{message}</output>
    </Tabs>
  );
}
